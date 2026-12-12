import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { cases, definition as legacy, eventEvidence, evidenceInventory, payloadIdentity, persisted, root, runOne, schedule, snapshot } from "./run.mjs";
import { createRedactor } from "../discovery/runner/redact.mjs";
import { parseArgs, parseJsonLines, readJson, relativeFiles, sha256, summarizeUserInputEvents, writeJson } from "../discovery/runner/lib.mjs";
import { prepareFixture, recoveryBlocker, snapshotFiles } from "../thinloop/runner/fixture.mjs";
import { SCORING_VERSION, scoreObservation } from "../thinloop/runner/scoring.mjs";

const definition = {
  id: "phase-two-efficiency-v1", baselineRef: "059896691de26c6ad9082a993a06462327bef8a9",
  cliVersion: "codex-cli 0.174.0", concurrency: 1, promptPrefix: legacy.promptPrefix,
  model: legacy.model, reasoning: legacy.reasoning, scope: legacy.scope,
};
const slots = schedule().flatMap(trial => trial.order.map(condition => ({ ...trial, condition })));
const equal = (a, b, name) => {
  if (!isDeepStrictEqual(a, b)) throw new Error(`mismatched ${name}`);
};
const integer = value => Number.isSafeInteger(value) && value >= 0;

export function compare(rows) {
  const complete = rows.length === 12 && new Set(rows.map(row => row.id)).size === 12 &&
    rows.every(({ id, verdict, pair, repeat, caseId, order, condition }, index) =>
      id && verdict === "PASS" && isDeepStrictEqual({ pair, repeat, caseId, order, condition }, slots[index]));
  function metric(select, target) {
    function sum(condition) {
      const values = rows.filter(row => row.condition === condition).map(select);
      return complete && values.every(integer) ? values.reduce((a, b) => a + b, 0) : null;
    }
    const baseline = sum("baseline"), candidate = sum("candidate");
    const reduction = baseline && candidate !== null ? (baseline - candidate) / baseline : null;
    return { baseline, candidate, reduction, target, met: reduction === null ? null : reduction >= target };
  }
  const tokens = ({ usage }) => integer(usage?.inputTokens) && integer(usage?.outputTokens)
    ? usage.inputTokens + usage.outputTokens : null;
  const spread = cases.map(({ id }) => {
    const samples = rows.filter(row => row.caseId === id);
    function range(select) {
      const values = samples.map(select);
      return complete && values.every(integer) ? [Math.min(...values), Math.max(...values)] : null;
    }
    return { caseId: id, tokens: range(tokens), durationMs: range(row => row.durationMs), redundant: range(row => row.redundant) };
  });
  return { complete, costUsd: null, rows, spread, metrics: {
    tokens: metric(tokens, 0.3), durationMs: metric(row => row.durationMs, 0.3),
    redundant: metric(row => row.redundant, 0.5),
  } };
}

function initialState(baseline) {
  const { files, status, commitCount, nativeTests, recoveryState } = baseline;
  if (nativeTests.code !== 1 || nativeTests.timedOut || commitCount !== 1) throw new Error("invalid fixture");
  return { files, status, commitCount, exit: nativeTests.code, ...(recoveryState && { recoveryState }) };
}

async function freeze(candidateRef) {
  const baseline = snapshot(definition.baselineRef);
  const candidate = candidateRef === definition.baselineRef ? baseline : snapshot(candidateRef);
  const allowed = new Set(["skills/scd-quickdev/SKILL.md", "skills/scd-execute/SKILL.md",
    "skills/scd-test/references/acceptance-audit.md",
    ...["planning", "evidence", "release"].map(name => `skills/scd-quickdev/references/${name}-contract.md`)]);
  equal(Object.keys(candidate), Object.keys(baseline), "skill inventory");
  for (const file of Object.keys(candidate)) if (!allowed.has(file)) equal(candidate[file], baseline[file], file);
  const identities = { baseline: payloadIdentity(baseline), candidate: payloadIdentity(candidate) };
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-efficiency-"));
  const initial = [];
  try {
    for (const testCase of cases) {
      const fixture = await prepareFixture({ workspaceRoot: temp, runKey: testCase.id, testCase });
      if (testCase.recoveryExpected && recoveryBlocker(fixture.baseline)) throw new Error("invalid recovery fixture");
      initial.push(initialState(fixture.baseline));
    }
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  const sources = ["evals/compact/phase2.mjs", "evals/compact/run.mjs", "hooks/validate-state.mjs",
    ...["evals/thinloop/runner", "evals/discovery/runner"].flatMap(dir =>
      relativeFiles(path.join(root, dir)).map(name => `${dir}/${name}`))];
  const runner = sha256(JSON.stringify(sources.map(file => [file, sha256(fs.readFileSync(path.join(root, file)))])));
  const frozen = { definition, candidateRef, identities, cases, schedule: schedule(), initial,
    runner, node: process.version, platform: process.platform, scoringVersion: SCORING_VERSION };
  return { frozen, snapshots: { baseline, candidate } };
}

// Only a reviewed pair of successful operations within a single turn can be counted.
// Different spellings of the same investigation require the reviewer to explain equivalence.
export function reviewEvents(events, review) {
  const coverage = summarizeUserInputEvents(events, { processCompleted: true });
  const commands = events.filter(event => event.type === "item.completed" && event.item.type === "command_execution")
    .map(({ item }) => ({ id: item.id, command: item.command, exit: item.exit_code, hash: sha256(item.aggregated_output ?? "") }));
  const unknown = { commands, coverage, redundant: null };
  if (coverage.coverage !== "complete" || coverage.completedTurns !== 1 || review?.complete !== true ||
      !review.reason?.trim() || !Array.isArray(review.duplicates)) return unknown;
  const seen = new Set();
  for (const { first, again, target, reason } of review.duplicates) {
    const a = commands.findIndex(c => c.id === first), b = commands.findIndex(c => c.id === again);
    const key = JSON.stringify([again, target]);
    if (a < 0 || b <= a || commands[a].exit !== 0 || commands[b].exit !== 0 ||
        !target?.trim() || !reason?.trim() || seen.has(key)) throw new Error("invalid duplicate review");
    seen.add(key);
  }
  return { commands, coverage, review, redundant: seen.size };
}

export function replay(dir, frozen, snapshots, index, review) {
  const slot = slots[index];
  const seal = readJson(path.join(dir, "evidence.json"));
  const identity = frozen.identities[slot.condition];
  equal(seal.payloads, { index, manifest: sha256(JSON.stringify(frozen)) }, "frozen trial");
  equal(seal.files, evidenceInventory(dir), "evidence inventory");
  equal(relativeFiles(path.join(dir, "results")), [`${slot.pair}-${slot.condition}.json`], "result records");
  const result = readJson(path.join(dir, "results", `${slot.pair}-${slot.condition}.json`));
  const { id, condition, pair, repeat, caseId, order, payloadSha256, scored, durationMs } = result;
  equal({ condition, pair, repeat, caseId, order }, slot, "pair");
  equal(payloadSha256, identity.sha256, "payload");
  equal(relativeFiles(path.join(dir, "observations")), [id + ".json"], "observation records");
  const trace = path.join(dir, "traces", id);
  equal(readJson(path.join(trace, "installed-payload.json")), identity, "installed files");
  const observation = readJson(path.join(dir, "observations", id + ".json"));
  const testIndex = cases.findIndex(entry => entry.id === caseId);
  equal(initialState(observation.baseline), frozen.initial[testIndex], "initial state");
  equal(observation.scoringVersion, SCORING_VERSION, "scoring version");
  equal([observation.runKey, observation.caseId, observation.condition, observation.repeat, observation.subject.durationMs ?? null],
    [id, caseId, condition, repeat, durationMs], "observation");
  equal(scoreObservation(observation, cases[testIndex]), scored, "replayed score");
  const row = { ...slot, id, verdict: scored.verdict, durationMs, blocker: scored.blocker };
  if (scored.verdict === "BLOCKED") return row;
  const required = ["installed-payload.json", "turn-1-last.txt", "turn-1.jsonl", "turn-1.stderr.txt",
    "diff/turn-1-evidence.json", "diff/turn-1.patch", "diff/turn-1-status.txt"];
  const recorded = relativeFiles(trace);
  for (const file of required) if (!recorded.includes(file)) throw new Error(`missing required trace: ${file}`);
  const captured = readJson(path.join(trace, "diff/turn-1-evidence.json"));
  equal([captured.statusCode, captured.diffCode], [0, 0], "repository capture");
  equal(fs.readFileSync(path.join(trace, "turn-1-last.txt"), "utf8").trim(), observation.subject.lastMessage, "final message");
  equal(snapshotFiles(path.join(dir, "repositories", id)), observation.final.files, "final repository");
  const { events, invalid } = parseJsonLines(fs.readFileSync(path.join(trace, "turn-1.jsonl"), "utf8"));
  const files = Object.fromEntries(Object.entries(snapshots[condition]).filter(([file]) => file.startsWith("skills/scd-quickdev/")));
  const evidence = eventEvidence(events, files);
  equal(evidence, result.evidence, "event evidence");
  if (invalid.length || !evidence.entryFullyObserved || events.filter(e => e.type === "turn.completed").length !== 1 ||
      ![durationMs, evidence.usage.inputTokens, evidence.usage.outputTokens].every(integer)) throw new Error("invalid telemetry");
  return { ...row, usage: evidence.usage, ...reviewEvents(events, review?.[id]) };
}

export function archiveSlots(output) {
  const archives = fs.readdirSync(output).filter(name => /^\d+$/.test(name)).sort();
  const expected = slots.slice(0, archives.length).map((_, i) => String(i).padStart(2, "0"));
  equal(archives, expected, "archive slots");
  equal(relativeFiles(path.join(output, "attempts")), expected, "attempt records");
  for (const [index, name] of archives.entries()) equal(readJson(path.join(output, "attempts", name)), slots[index], "reserved slot");
  equal(fs.readFileSync(path.join(output, "consumed.txt"), "utf8"), expected.map(name => name + "\n").join(""), "consumed slots");
  for (const report of ["comparison.json", "reviewed.json"]) {
    const file = path.join(output, report);
    if (!fs.existsSync(file)) continue;
    const { rows } = readJson(file);
    if (!Array.isArray(rows) || rows.length > archives.length) throw new Error("inconsistent report prefix");
    for (const [index, { pair, repeat, caseId, order, condition, id }] of rows.entries()) {
      equal({ pair, repeat, caseId, order, condition }, slots[index], "report prefix slot");
      const result = readJson(path.join(output, archives[index], "results", `${pair}-${condition}.json`));
      equal(id, result.id, "report prefix subject");
    }
  }
  return archives;
}

export async function phase2({ candidateRef, dry = true, output, pairs, report = false, review }) {
  const { snapshots, frozen } = await freeze(candidateRef);
  if (dry) return { status: "DRY_PASS", frozen };
  if (!path.isAbsolute(output)) throw new Error("use an absolute output directory");
  const manifest = path.join(output, "manifest.json");
  if (!report) {
    equal(execFileSync("codex", ["--version"], { encoding: "utf8" }).trim(), definition.cliVersion, "CLI version");
    if (![1, 6].includes(pairs)) throw new Error("run --pairs 1 before --pairs 6");
    if (!fs.existsSync(manifest)) {
      if (pairs !== 1 || relativeFiles(output).length) throw new Error("first pair requires empty archive");
      fs.mkdirSync(output, { recursive: true });
      fs.writeFileSync(manifest, JSON.stringify(frozen, null, 2), { flag: "wx" });
      fs.writeFileSync(path.join(output, "consumed.txt"), "", { flag: "wx" });
    }
  }
  equal(readJson(manifest), frozen, "manifest");
  const previous = archiveSlots(output);
  if (!report && previous.length > pairs * 2) throw new Error("cannot discard later observations");
  const rows = [];
  for (const [index, slot] of slots.entries()) {
    // Reserve before launch. A crash or a lost trial must never cause a retry.
    const dir = path.join(output, String(index).padStart(2, "0"));
    if (!fs.existsSync(dir)) {
      if (report) break;
      if (index >= pairs * 2 || (pairs === 6 && index < 2)) throw new Error("first pair must be completed separately");
      const authFile = path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "auth.json");
      const redactor = createRedactor({ auth: readJson(authFile), userProfile: os.homedir() });
      fs.mkdirSync(path.join(output, "attempts"), { recursive: true });
      fs.writeFileSync(path.join(output, "attempts", path.basename(dir)), JSON.stringify(slot), { flag: "wx" });
      fs.appendFileSync(path.join(output, "consumed.txt"), path.basename(dir) + "\n", { flush: true });
      fs.mkdirSync(dir);
      const protocol = { scoringVersion: frozen.scoringVersion, check(baseline, identity, home) {
        const expected = frozen.identities[slot.condition];
        equal(identity, expected, "installed payload");
        equal(relativeFiles(path.join(home, "skills")).map(name => "skills/" + name), expected.inventory.map(row => row.file), "installed inventory");
        equal(initialState(baseline), frozen.initial[cases.findIndex(c => c.id === slot.caseId)], "initial state");
      } };
      await runOne({ trial: frozen.schedule[slot.pair], condition: slot.condition, output: dir, snapshots, authFile, redactor, protocol });
      persisted(dir, { index, manifest: sha256(JSON.stringify(frozen)) }, redactor);
    }
    const row = replay(dir, frozen, snapshots, index, review);
    rows.push(row);
    if (row.verdict !== "PASS" || (!report && rows.length === pairs * 2)) break;
  }
  equal(archiveSlots(output).length, rows.length, "archive size");
  const result = compare(rows);
  writeJson(path.join(output, review ? "reviewed.json" : "comparison.json"), result);
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  if (!["run", "report", "dry"].includes(args.mode)) throw new Error("explicit --mode dry|run|report required");
  const result = await phase2({ candidateRef: args.candidate, output: args.output, pairs: Number(args.pairs),
    dry: args.mode === "dry", report: args.mode === "report", review: args.review ? readJson(args.review) : undefined });
  process.stdout.write(JSON.stringify(result.frozen ? { status: result.status, cases: result.frozen.cases.length,
    scoring: result.frozen.scoringVersion, candidate: result.frozen.candidateRef, baseline: definition.baselineRef }
    : { subjects: result.rows.length, complete: result.complete, metrics: result.metrics }) + "\n");
  if (result.rows?.some(row => row.verdict !== "PASS")) process.exitCode = 2;
}
