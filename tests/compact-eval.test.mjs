import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readJson, sha256, writeJson } from "../evals/discovery/runner/lib.mjs";
import { scoreObservation } from "../evals/thinloop/runner/scoring.mjs";
import { phase2, compare, reviewEvents, archiveSlots, replay } from "../evals/compact/phase2.mjs";
import { cases, persisted, definition, eventEvidence, payloadIdentity, prompt, schedule, snapshot } from "../evals/compact/run.mjs";

test("compact comparison freezes three paired tasks, two repeats and interleaved order", () => {
  const pairs = schedule();
  assert.equal(pairs.length, 6);
  assert.equal(pairs.flatMap(pair => pair.order).length, 12);
  for (const testCase of cases) assert.equal(pairs.filter(pair => pair.caseId === testCase.id).length, 2);
  pairs.forEach((pair, index) => assert.deepEqual(pair.order, index % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"]));
  assert.equal(definition.concurrency, 2);
  assert.equal(definition.model, "gpt-6-astra");
  assert.equal(definition.cliVersion, "codex-cli 0.153.0");
  for (const testCase of cases) {
    assert.match(prompt(testCase), /显式使用 \$scd-quickdev/);
    assert.match(prompt(testCase), /不创建分支或工作树，不提交或合并/);
    assert.doesNotMatch(prompt(testCase), /baseline|candidate|评分|hiddenCheck/);
  }
});

test("payload identity covers all frozen files and changes with bytes or names", () => {
  const baseline = snapshot(definition.baselineQuickdevRef, "skills/scd-quickdev/");
  assert.ok(baseline["skills/scd-quickdev/SKILL.md"]);
  assert.ok(baseline["skills/scd-quickdev/references/issue-delivery-contract.md"]);
  const before = payloadIdentity(baseline);
  assert.notEqual(payloadIdentity({ ...baseline, "skills/scd-quickdev/SKILL.md": "changed" }).sha256, before.sha256);
  assert.notEqual(payloadIdentity({ ...baseline, "skills/scd-quickdev/new.md": "new" }).sha256, before.sha256);
  assert.throws(() => snapshot("HEAD"), /full commit SHA/);
});

test("loading proof requires a successful full read and usage keeps absent counters unknown", () => {
  const files = { "skills/scd-quickdev/SKILL.md": "# entry\ncomplete content\n" };
  const command = { type: "item.completed", item: { type: "command_execution", id: "read", command: "cat $CODEX_HOME/skills/scd-quickdev/SKILL.md", exit_code: 0, aggregated_output: files[Object.keys(files)[0]] } };
  const evidence = eventEvidence([command, { type: "turn.completed", usage: { input_tokens: 10, output_tokens: 2 } }], files);
  assert.equal(evidence.entryFullyObserved, true);
  assert.equal(evidence.knownCompletedCommands, 1);
  assert.deepEqual(evidence.usage, { inputTokens: 10, outputTokens: 2, cachedInputTokens: null, cacheWriteInputTokens: null, reasoningOutputTokens: null });
  assert.equal(eventEvidence([{ ...command, item: { ...command.item, aggregated_output: "# entry\n[truncated]" } }], files).entryFullyObserved, false);
  assert.equal(eventEvidence([{ ...command, item: { ...command.item, exit_code: 1 } }], files).entryFullyObserved, false);
  const unknown = eventEvidence([{ type: "item.completed", item: { type: "new_tool_type" } }], files);
  assert.equal(unknown.toolCountCoverage, "partial");
  assert.equal(unknown.usage.inputTokens, null);
});

test("paired summary preserves unknown usage rather than summing incomplete samples", async () => {
  const { summarize } = await import("../evals/compact/report.mjs");
  const identity = { bytes: 20, chars: 10, inventory: [{ file: "skills/scd-quickdev/SKILL.md", bytes: 20, chars: 10 }] };
  const row = (condition, inputTokens) => ({ condition, durationMs: 5,
    evidence: { usage: { inputTokens, outputTokens: 2 }, knownCompletedCommands: 1, knownCompletedToolItems: 1,
      toolCountCoverage: "partial", entryFullyObserved: true,
      reads: [{ file: "skills/scd-quickdev/SKILL.md", fullContentObserved: true }] },
    scored: { verdict: "PASS", metrics: { userInterruptRequests: null }, facts: { completionDeclaration: { state: "unknown" } } },
  });
  const summary = summarize([row("baseline", 100), row("baseline", 150), row("candidate", 50), row("candidate", null)], { baseline: identity, candidate: identity });
  assert.deepEqual(summary.baseline.tokens.inputTokens, { total: 250, known: 2 });
  assert.deepEqual(summary.candidate.tokens.inputTokens, { total: null, known: 1 });
  assert.equal(summary.candidate.tokens.cachedInputTokens.total, null);
  assert.equal(summary.candidate.costUsd, null);
  assert.equal(summary.candidate.userInputUnknownSamples, 2);
  assert.equal(summary.candidate.completionDeclarationUnknownSamples, 2);
  assert.equal(summary.candidate.toolCoveragePartialSamples, 2);
  assert.equal(summary.candidate.entryFullReadSamples, 2);
});


const ref = "059896691de26c6ad9082a993a06462327bef8a9";

test("A1: dry run freezes both complete payloads and all three valid initial states under v2", async () => {
  const { frozen } = await phase2({ candidateRef: ref, dry: true });
  assert.equal(frozen.definition.cliVersion, "codex-cli 0.174.0");
  assert.equal(frozen.definition.baselineRef, ref);
  assert.equal(frozen.definition.concurrency, 1);
  assert.equal(frozen.scoringVersion, "v2");
  assert.deepEqual(frozen.identities.baseline, frozen.identities.candidate);
  assert.ok(frozen.identities.baseline.inventory.some(row => row.file === "skills/scd-test/SKILL.md"));
  assert.equal(frozen.initial.length, 3);
  assert.deepEqual(frozen.initial[1].recoveryState.issues, []);
  assert.deepEqual(frozen.schedule, schedule());
});

function matched() {
  return schedule().flatMap(pair => pair.order.map(condition => {
    const base = condition === "baseline";
    return { ...pair, condition, id: pair.pair + condition, verdict: "PASS",
      usage: { inputTokens: base ? 95 : 65, outputTokens: 5, cachedInputTokens: 20, reasoningOutputTokens: 4 },
      durationMs: base ? 100 : 70, redundant: base ? 2 : 1 };
  }));
}

test("A2: exactly matched totals meet inclusive thresholds, without adding cached or reasoning twice", () => {
  const result = compare(matched());
  assert.deepEqual(result.metrics?.tokens, { baseline: 600, candidate: 420, reduction: 0.3, target: 0.3, met: true });
  assert.deepEqual(result.metrics.durationMs, result.metrics.tokens);
  assert.deepEqual(result.metrics.redundant, { baseline: 12, candidate: 6, reduction: 0.5, target: 0.5, met: true });
  assert.equal(result.costUsd, null);
});

test("A2: missing, duplicate, failed, misordered or mixed samples cannot support savings", () => {
  const rows = matched();
  const invalid = [rows.slice(1), [...rows, rows[0]], rows.toReversed(),
    ...[{ id: rows[1].id }, { verdict: "FAIL" }, { caseId: "other" }, { repeat: 2 }, { condition: "candidate" }]
      .map(change => [{ ...rows[0], ...change }, ...rows.slice(1)])];
  for (const sample of invalid) assert.equal(compare(sample).metrics?.tokens?.met, null);
  for (const row of rows) {
    row.usage.outputTokens = null;
    row.durationMs = 0;
    row.redundant = null;
  }
  for (const metric of Object.values(compare(rows).metrics)) assert.equal(metric.met, null);
});

test("A1: losing a middle slot or the last trial must not replenish the run budget", t => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "phase-two-test-"));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  fs.mkdirSync(path.join(output, "attempts"));
  for (const slot of ["00", "02"]) {
    fs.mkdirSync(path.join(output, slot));
    fs.writeFileSync(path.join(output, "attempts", slot), "{}");
  }
  assert.throws(() => archiveSlots(output), /archive slots/);
  fs.rmdirSync(path.join(output, "02"));
  assert.throws(() => archiveSlots(output), /attempt records/);
  fs.unlinkSync(path.join(output, "attempts", "02"));
  fs.unlinkSync(path.join(output, "attempts", "00"));
  assert.throws(() => archiveSlots(output), /attempt records/);
  const record = path.join(output, "attempts", "00");
  writeJson(record, { ...schedule()[0], condition: "candidate" });
  assert.throws(() => archiveSlots(output), /reserved slot/);
  writeJson(record, { ...schedule()[0], condition: "baseline" });
  fs.writeFileSync(path.join(output, "consumed.txt"), "00\n");
  assert.deepEqual(archiveSlots(output), ["00"]);
  fs.unlinkSync(record);
  fs.rmdirSync(path.join(output, "00"));
  assert.throws(() => archiveSlots(output), /consumed slots/);
});

test("A3: only reviewed successful redundant events count, incomplete traces stay unknown", () => {
  const read = (id, command, exit = 0) => ["item.started", "item.completed"].map(type =>
    ({ type, item: { id, type: "command_execution", command, exit_code: exit } }));
  const events = [{ type: "thread.started" }, { type: "turn.started" },
    ...read("a", "cat x"), ...read("b", "sed -n '1,$p' x"), ...read("c", "head y"),
    ...read("d", "tail y"), ...read("e", "node --test", 1), ...read("f", "edit x"),
    ...read("g", "node --test"), ...read("h", "cat x"), { type: "turn.completed" }];
  const duplicate = { first: "a", again: "b", target: "x", reason: "same full file, unchanged context" };
  const review = { complete: true, reason: "c/d extend coverage, g/h follow edits", duplicates: [duplicate] };
  assert.equal(reviewEvents(events, review).redundant, 1);
  assert.equal(reviewEvents(events).redundant, null);
  assert.equal(reviewEvents(events, { ...review, complete: false }).redundant, null);
  assert.equal(reviewEvents([...events, { type: "unknown" }], review).redundant, null);
  for (const first of ["independent-review", "e", "h"]) {
    assert.throws(() => reviewEvents(events, { ...review, duplicates: [{ ...duplicate, first, again: "g" }] }), /invalid/);
  }
  assert.throws(() => reviewEvents(events, { ...review, duplicates: [duplicate, duplicate] }), /invalid/);
});

test("A1: replay requires the complete ordered inventory and every mandatory artifact", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "phase-two-seal-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const payload = { "skills/scd-quickdev/SKILL.md": "test" };
  const identity = payloadIdentity(payload);
  const initial = { files: {}, status: [], commitCount: 1, exit: 1 };
  const frozen = { identities: { baseline: identity }, initial: [initial] };
  const slot = { ...schedule()[0], condition: "baseline" };
  const observation = { runKey: "sample", category: cases[0].category, caseId: slot.caseId, condition: slot.condition, repeat: 1, scoringVersion: "v2",
    baseline: { ...initial, nativeTests: { code: 1 } }, subject: { durationMs: 5, lastMessage: "OK", code: 0, timedOut: false },
    final: { nativeTests: { code: 0 }, hidden: { ok: true, summary: "fixture" }, files: { "src/clamp.mjs": sha256("fixed") },
      changedFiles: ["src/clamp.mjs"], commitCount: 1 } };
  const events = [{ type: "item.completed", item: { type: "command_execution", id: "read", command: "cat SKILL.md",
    exit_code: 0, aggregated_output: "test" } }, { type: "turn.completed", usage: { input_tokens: 10, output_tokens: 2 } }];
  writeJson(path.join(dir, "observations/sample.json"), observation);
  writeJson(path.join(dir, "results/0-baseline.json"), { ...slot, id: "sample", durationMs: 5, evidence: eventEvidence(events, payload),
    payloadSha256: identity.sha256, scored: scoreObservation(observation, cases[0]) });
  writeJson(path.join(dir, "traces/sample/installed-payload.json"), identity);
  const trace = path.join(dir, "traces/sample");
  writeJson(path.join(trace, "diff/turn-1-evidence.json"), { statusCode: 0, diffCode: 0 });
  fs.writeFileSync(path.join(trace, "turn-1-last.txt"), "OK");
  fs.writeFileSync(path.join(trace, "turn-1.jsonl"), events.map(event => JSON.stringify(event)).join("\n"));
  for (const name of ["diff/turn-1-status.txt", "diff/turn-1.patch", "turn-1.stderr.txt"]) fs.writeFileSync(path.join(trace, name), "");
  fs.mkdirSync(path.join(dir, "repositories/sample/src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "repositories/sample/src/clamp.mjs"), "fixed");
  const sealFiles = () => persisted(dir, { index: 0, manifest: sha256(JSON.stringify(frozen)) }, text => ({ text, secretReplacements: 0 }));
  sealFiles();
  const file = path.join(dir, "evidence.json");
  const seal = readJson(file);
  const check = () => replay(dir, frozen, { baseline: payload }, 0);
  assert.equal(check().verdict, "PASS");
  for (const files of [[], seal.files.slice(1), [...seal.files, seal.files[0]], seal.files.toReversed()]) {
    writeJson(file, { ...seal, files });
    assert.throws(check, /evidence inventory/);
  }
  writeJson(file, seal);
  for (const name of ["turn-1-last.txt", "diff/turn-1-evidence.json", "turn-1.jsonl", "turn-1.stderr.txt", "diff/turn-1.patch"]) {
    const target = path.join(trace, name);
    const content = fs.readFileSync(target);
    fs.unlinkSync(target);
    sealFiles();
    assert.throws(check, /required trace/);
    fs.writeFileSync(target, content);
  }
  writeJson(file, seal);
  fs.appendFileSync(path.join(dir, "observations/sample.json"), " ");
  assert.throws(check, /evidence inventory/);
});

test("A1: both existing reports must be prefixes of the same retained trials before resume or report", t => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "phase-two-prefix-"));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  const pair = schedule()[0];
  const rows = pair.order.map((condition, i) => ({ ...pair, condition, id: "subject-" + i }));
  for (const [index, row] of rows.entries()) {
    writeJson(path.join(output, "attempts", "0" + index), { ...pair, condition: row.condition });
    writeJson(path.join(output, "0" + index, "results", "0-" + row.condition + ".json"), row);
  }
  fs.writeFileSync(path.join(output, "consumed.txt"), "00\n01\n");
  for (const name of ["comparison.json", "reviewed.json"]) {
    const report = path.join(output, name);
    writeJson(report, { rows: rows.slice(0, 1) });
    assert.deepEqual(archiveSlots(output), ["00", "01"]);
    for (const changed of [[...rows, ...rows], [{ ...rows[0], id: "wrong" }], rows.toReversed()]) {
      writeJson(report, { rows: changed });
      assert.throws(() => archiveSlots(output), /report prefix/);
    }
    writeJson(report, { rows });
  }
});
