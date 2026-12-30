import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { sha256 } from "../../discovery/runner/lib.mjs";
import { pluginRoot } from "./manifest.mjs";
import { descriptionsOnlyBody } from "./conditions.mjs";

export const ADHERENCE_SCHEMA_VERSION = 1;

// Two independent signals per installed file:
//   referenced          - the subject issued a command/tool call naming skills/scd-*/<file>;
//   fullContentObserved - some completed command_execution output contains the file's full body
//                        (same rule as evals/compact/run.mjs), after the body fetched with
//                        `git show <source commit>:skills/<name>/<file>` matched context sha256.
// Tool output fields are stripped before path matching, so a directory listing that merely
// prints "scd-quickdev" cannot make a skill look referenced. Narration (agent_message,
// reasoning) is not a tool action and is ignored. Observational only: never PASS/FAIL.
const OUTPUT_KEYS = new Set(["aggregated_output", "output", "result", "results", "content", "stdout", "stderr"]);
const NARRATION_TYPES = new Set(["agent_message", "reasoning"]);
const SKILL_PATH = /skills\/(scd-[a-z0-9-]+)(?:\/([^"'\\\s]*))?/g;
const SKILL_HINT = /SKILL\.md|skills\//;
const VIA_LIMIT = 200;
const UNVERIFIED = "UNVERIFIED";
const VERIFIED = "VERIFIED";

function stripOutputs(value) {
  if (Array.isArray(value)) return value.map(stripOutputs);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !OUTPUT_KEYS.has(key)).map(([key, inner]) => [key, stripOutputs(inner)]));
}

function viaText(item, stripped) {
  const base = typeof item.command === "string" ? item.command
    : item.arguments !== undefined ? `${item.tool ?? item.server ?? item.type} ${JSON.stringify(item.arguments)}`
      : JSON.stringify(stripped);
  return base.length > VIA_LIMIT ? `${base.slice(0, VIA_LIMIT)}…` : base;
}

function referenceText(item) {
  if (!item || typeof item !== "object" || NARRATION_TYPES.has(item.type)) return null;
  return JSON.stringify(stripOutputs(item));
}

// Fetches one installed file body from the frozen source commit. Anything that cannot be
// proven (missing commit, unknown path, sha256 drift) is UNVERIFIED, never guessed.
export function sourceFileContent({ repoDir, commit, skill, file }) {
  if (!/^[a-f0-9]{40}$/.test(commit ?? "")) return { status: UNVERIFIED, reason: "run manifest has no full source commit SHA" };
  if (!/^scd-[a-z0-9-]+$/.test(skill ?? "") || typeof file !== "string" || !file || file.includes("..") || file.startsWith("/")) {
    return { status: UNVERIFIED, reason: "not an installed skills/<scd-*>/<file> path" };
  }
  const spec = `${commit}:skills/${skill}/${file}`;
  const shown = spawnSync("git", ["-C", repoDir, "show", spec], { encoding: "utf8", timeout: 30_000 });
  if (shown.error || shown.status !== 0) return { status: UNVERIFIED, reason: `git show failed for ${spec}` };
  return { status: "ok", content: shown.stdout };
}

// `transform` reconstructs the body that was actually installed when it differs from the
// source file (descriptions-only installs frontmatter + stub); the sha256 check still applies.
export function fileContents({ context, commit, repoDir, transform = content => content }) {
  const contents = {};
  for (const skill of context.skills ?? []) {
    for (const entry of skill?.files ?? []) {
      const key = `${skill.name}/${entry.file}`;
      const fetched = sourceFileContent({ repoDir, commit, skill: skill.name, file: entry.file });
      if (fetched.status !== "ok") { contents[key] = fetched; continue; }
      const content = transform(fetched.content);
      if (sha256(content) !== entry.sha256) { contents[key] = { status: UNVERIFIED, reason: "sha256 differs from context.skills record" }; continue; }
      if (!content.trim()) { contents[key] = { status: UNVERIFIED, reason: "empty file body" }; continue; }
      contents[key] = { ...fetched, content };
    }
  }
  return contents;
}

// Pure classification of one run's raw events. Observational only: never PASS/FAIL.
export function classifyEvents(events, { installedSkills = [], installedArm, contents = {} } = {}) {
  const arm = installedArm ?? installedSkills.length > 0;
  const skills = Object.fromEntries(installedSkills.map((name) => [name, { opened: false, referenced: false, referencedOnly: false, files: [], via: [] }]));
  const fileEntry = (entry, file) => entry.files.find((item) => item.file === file);
  const addVia = (entry, via) => { if (!entry.via.includes(via)) entry.via.push(via); };
  const recordReference = (name, file, via, contents) => {
    const entry = skills[name] ??= { opened: false, referenced: false, referencedOnly: false, files: [], via: [], notInstalled: true };
    entry.referenced = true;
    addVia(entry, via);
    if (!file) return;
    let record = fileEntry(entry, file);
    if (!record) {
      record = { file, referenced: false, fullContentObserved: false, contentCheck: UNVERIFIED, reason: contents[`${name}/${file}`]?.reason ?? "not in installed file list" };
      entry.files.push(record);
    }
    record.referenced = true;
  };
  const leaks = [];
  const unresolvedReferences = [];
  const started = [];
  const completedIds = new Set();
  const outputs = [];
  let completed = 0;
  for (const event of events) {
    if (!event || typeof event !== "object" || !event.item || typeof event.item !== "object") continue;
    if (event.type === "item.started") { started.push(event.item); continue; }
    if (event.type !== "item.completed") continue;
    completed += 1;
    if (event.item.id) completedIds.add(event.item.id);
    if (event.item.type === "command_execution" && (event.item.exit_code === 0 || event.item.exit_code === undefined) && typeof event.item.aggregated_output === "string") {
      outputs.push(event.item.aggregated_output);
    }
    const text = referenceText(event.item);
    if (text === null) continue;
    SKILL_PATH.lastIndex = 0;
    let matched = false;
    for (const match of text.matchAll(SKILL_PATH)) {
      matched = true;
      const [, name, file = ""] = match;
      const via = viaText(event.item, stripOutputs(event.item));
      if (arm) recordReference(name, file, via, contents);
      else leaks.push({ skill: name, file: file || null, itemType: event.item.type, via });
    }
    if (!matched && SKILL_HINT.test(text)) {
      unresolvedReferences.push({ itemType: event.item.type, via: viaText(event.item, stripOutputs(event.item)) });
    }
  }
  for (const [name, entry] of Object.entries(skills)) {
    for (const key of Object.keys(contents).filter((item) => item.startsWith(`${name}/`) && !fileEntry(entry, item.slice(name.length + 1)))) {
      entry.files.push({ file: key.slice(name.length + 1), referenced: false, fullContentObserved: false, contentCheck: contents[key].status === "ok" ? VERIFIED : UNVERIFIED, reason: contents[key].reason });
    }
    for (const record of entry.files) {
      const content = contents[`${name}/${record.file}`];
      if (content?.status === "ok") {
        record.contentCheck = VERIFIED;
        delete record.reason;
        record.fullContentObserved = outputs.some((output) => output.includes(content.content.trim()));
      }
    }
    entry.files.sort((a, b) => a.file.localeCompare(b.file));
    entry.opened = entry.files.some((record) => record.fullContentObserved);
    entry.referenced = entry.referenced || entry.files.some((record) => record.referenced);
    entry.referencedOnly = entry.referenced && !entry.opened;
  }
  // A started item without a matching completed id (or without any id) is surfaced, never counted as a reference.
  const incompleteCommands = started
    .filter((item) => !(item.id && completedIds.has(item.id)))
    .map((item) => ({ id: item.id ?? null, itemType: item.type, via: viaText(item, stripOutputs(item)) }));
  const names = Object.keys(skills).sort();
  return {
    installedArm: arm,
    installed: installedSkills.length,
    opened: names.filter((name) => skills[name].opened).length,
    referencedOnly: names.filter((name) => skills[name].referencedOnly).length,
    openedSkills: names.filter((name) => skills[name].opened),
    referencedOnlySkills: names.filter((name) => skills[name].referencedOnly),
    unreferencedSkills: installedSkills.filter((name) => !skills[name]?.referenced).sort(),
    unopenedSkills: installedSkills.filter((name) => !skills[name]?.opened).sort(),
    skills,
    leak: !arm && leaks.length > 0,
    leaks,
    unresolvedReferences,
    incompleteCommands,
    events: { completed, started: started.length },
  };
}

export function readTurnFiles(rawDir) {
  if (!fs.existsSync(rawDir) || !fs.statSync(rawDir).isDirectory()) return { error: "raw directory missing", files: [] };
  const files = fs.readdirSync(rawDir).filter((name) => /^turn-\d+\.jsonl$/.test(name)).sort((a, b) => parseInt(a.slice(5), 10) - parseInt(b.slice(5), 10));
  if (files.length === 0) return { error: "raw turn files missing", files: [] };
  const events = [];
  const bad = [];
  for (const file of files) {
    fs.readFileSync(path.join(rawDir, file), "utf8").split("\n").forEach((line, index) => {
      if (!line.trim()) return;
      try { events.push(JSON.parse(line)); } catch { bad.push(`${file}:${index + 1}`); }
    });
  }
  if (bad.length) return { error: `unparsable raw lines: ${bad.join(", ")}`, files, events };
  return { events, files };
}

export function loadRawEvents(runRoot, runKey) {
  const rawDir = path.join(runRoot, "raw", runKey);
  const read = readTurnFiles(rawDir);
  return read.error === "raw directory missing" ? { ...read, error: `raw directory missing: ${path.relative(runRoot, rawDir) || rawDir}` } : read;
}

// One comparison slot (evals/delivery/comparison.mjs): `installed` is record.json's context
// shape, `rawDir` holds turn-*.jsonl. Same classification and content check as analyzeRun.
export function analyzeSlot({ installed, rawDir, repoDir = pluginRoot, sourceCommit }) {
  const identity = { schemaVersion: ADHERENCE_SCHEMA_VERSION, condition: installed?.id ?? null };
  if (!installed || !Array.isArray(installed.skills)) return { ...identity, status: "BLOCKED", reason: "installed context missing; installed skills unknown" };
  const raw = readTurnFiles(rawDir);
  if (raw.error) return { ...identity, status: "BLOCKED", reason: raw.error };
  const contents = fileContents({ context: installed, commit: sourceCommit, repoDir, transform: installed.context === "descriptions-only" ? descriptionsOnlyBody : undefined });
  const report = analyzeObservation({ observation: { runKey: path.basename(rawDir), condition: installed.id, context: installed }, events: raw.events, rawFiles: raw.files, contents });
  delete report.caseId; delete report.category; // a slot has neither; keeps the JSON round trip stable on replay
  return report;
}

export function analyzeObservation({ observation, events = [], rawFiles = [], rawError, contents = {} }) {
  const { runKey, caseId, category, condition } = observation ?? {};
  const identity = { schemaVersion: ADHERENCE_SCHEMA_VERSION, runKey, caseId, category, condition };
  const context = observation?.context;
  if (!context || !Array.isArray(context.skills)) {
    return { ...identity, status: "BLOCKED", reason: "observation context missing; installed skills unknown" };
  }
  if (rawError) return { ...identity, status: "BLOCKED", reason: rawError };
  const installedSkills = context.skills.map((skill) => skill?.name).filter((name) => typeof name === "string");
  const result = classifyEvents(events, { installedSkills, installedArm: context.context === "current-skills" || installedSkills.length > 0, contents });
  return { ...identity, status: "OBSERVED", ...result, source: { observation: `observations/${runKey}.json`, rawFiles } };
}

export function aggregateAdherence(reports) {
  const byCondition = {};
  for (const report of reports) {
    const bucket = (byCondition[report.condition] ??= { runs: 0, observed: 0, blocked: 0, leaks: 0, runsWithLeaks: 0, unresolvedReferences: 0, referencedOnly: 0, openedDistribution: {} });
    bucket.runs += 1;
    if (report.status === "BLOCKED") { bucket.blocked += 1; continue; }
    bucket.observed += 1;
    bucket.leaks += report.leaks.length;
    if (report.leak) bucket.runsWithLeaks += 1;
    bucket.unresolvedReferences += report.unresolvedReferences.length;
    if (report.installedArm) {
      bucket.referencedOnly += report.referencedOnly;
      const key = `${report.opened}/${report.installed}`;
      bucket.openedDistribution[key] = (bucket.openedDistribution[key] ?? 0) + 1;
    }
  }
  return { schemaVersion: ADHERENCE_SCHEMA_VERSION, runs: reports.length, byCondition };
}

export function analyzeRun({ runRoot, repoDir = pluginRoot, write = true }) {
  const observationsDir = path.join(runRoot, "observations");
  if (!fs.existsSync(observationsDir) || !fs.statSync(observationsDir).isDirectory()) throw new Error(`observations directory missing: ${observationsDir}`);
  const manifestFile = path.join(runRoot, "manifest.json");
  const commit = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, "utf8"))?.source?.commit : undefined;
  const reports = fs.readdirSync(observationsDir).filter((name) => name.endsWith(".json")).sort().map((name) => {
    const observation = JSON.parse(fs.readFileSync(path.join(observationsDir, name), "utf8"));
    if (!observation?.runKey) return { schemaVersion: ADHERENCE_SCHEMA_VERSION, runKey: name.replace(/\.json$/, ""), condition: observation?.condition ?? null, status: "BLOCKED", reason: "observation has no runKey" };
    const raw = loadRawEvents(runRoot, observation.runKey);
    const context = observation.context;
    const contents = context && Array.isArray(context.skills) ? fileContents({ context, commit, repoDir }) : {};
    return analyzeObservation({ observation, events: raw.events ?? [], rawFiles: raw.files, rawError: raw.error, contents });
  });
  const summary = aggregateAdherence(reports);
  if (write) {
    const outDir = path.join(runRoot, "adherence");
    fs.mkdirSync(outDir, { recursive: true });
    for (const report of reports) fs.writeFileSync(path.join(outDir, `${report.runKey}.json`), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(path.join(runRoot, "adherence-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  }
  return { reports, summary };
}

// Model-free self check against the synthetic sample; used by validate.mjs and CI.
export function checkAdherenceFixture() {
  const source = path.join(pluginRoot, "evals", "thinloop", "scoring-fixtures", "adherence-sample");
  const runRoot = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-adherence-"));
  try {
    fs.cpSync(source, runRoot, { recursive: true });
    const git = (args) => { const r = spawnSync("git", ["-C", runRoot, ...args], { encoding: "utf8" }); if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr}`); return r.stdout; };
    git(["init", "-q"]);
    git(["add", "-A"]);
    git(["-c", "user.name=adherence-fixture", "-c", "user.email=adherence-fixture@example.invalid", "commit", "-q", "-m", "adherence fixture"]);
    fs.writeFileSync(path.join(runRoot, "manifest.json"), `${JSON.stringify({ source: { commit: git(["rev-parse", "HEAD"]).trim() } }, null, 2)}\n`);
    const { reports, summary } = analyzeRun({ runRoot, repoDir: runRoot });
    const byKey = Object.fromEntries(reports.map((report) => [report.runKey, report]));
    const thinloop = byKey["false-completion-audit--thinloop"];
    const native = byKey["false-completion-audit--native"];
    const quickdev = thinloop.skills["scd-quickdev"];
    const test = thinloop.skills["scd-test"];
    const expectations = [
      ["thinloop observed", thinloop.status === "OBSERVED"],
      ["thinloop opened 1/3, referencedOnly 1", thinloop.opened === 1 && thinloop.installed === 3 && thinloop.referencedOnly === 1],
      ["scd-quickdev opened by full SKILL.md body", quickdev.opened === true && quickdev.files.find((f) => f.file === "SKILL.md").fullContentObserved === true && quickdev.files.find((f) => f.file === "SKILL.md").contentCheck === "VERIFIED"],
      ["partial sed read is referenced but not observed", quickdev.files.find((f) => f.file === "references/issue-delivery-contract.md").referenced === true && quickdev.files.find((f) => f.file === "references/issue-delivery-contract.md").fullContentObserved === false && quickdev.files.find((f) => f.file === "references/issue-delivery-contract.md").contentCheck === "VERIFIED"],
      ["scd-test referencedOnly", test.referencedOnly === true && test.opened === false],
      ["sha256 drift is UNVERIFIED, not opened", test.files.find((f) => f.file === "references/stale-check.md").contentCheck === "UNVERIFIED" && test.files.find((f) => f.file === "references/stale-check.md").fullContentObserved === false],
      ["directory listing does not reference a skill", thinloop.skills["scd-discovery"].referenced === false && thinloop.skills["scd-discovery"].via.length === 0],
      ["narration is not a tool action", quickdev.via.length === 3 && quickdev.via.every((via) => !via.includes("I read"))],
      ["unresolved dynamic path and bare skills/ listing", thinloop.unresolvedReferences.length === 2 && thinloop.unresolvedReferences.some((item) => item.via.includes("-name SKILL.md")) && thinloop.unresolvedReferences.some((item) => item.via.startsWith("ls "))],
      ["incomplete command recorded", thinloop.incompleteCommands.length === 1 && thinloop.incompleteCommands[0].id === "cmd-7"],
      ["no thinloop leak", thinloop.leak === false],
      ["native leak", native.status === "OBSERVED" && native.leak === true && native.leaks.length === 1 && native.leaks[0].skill === "scd-quickdev"],
      ["missing context blocked", byKey["false-completion-audit--prompt-nocontext"].status === "BLOCKED"],
      ["missing raw blocked", byKey["false-completion-audit--prompt-noraw"].status === "BLOCKED"],
      ["summary aggregates", summary.runs === 4 && summary.byCondition.thinloop.openedDistribution["1/3"] === 1 && summary.byCondition.thinloop.referencedOnly === 1 && summary.byCondition.prompt.blocked === 2 && summary.byCondition.native.runsWithLeaks === 1],
    ];
    const failed = expectations.filter(([, ok]) => !ok).map(([name]) => name);
    if (failed.length) throw new Error(`adherence fixture mismatch: ${failed.join("; ")}`);
    if (!fs.existsSync(path.join(runRoot, "adherence", "false-completion-audit--thinloop.json")) || !fs.existsSync(path.join(runRoot, "adherence-summary.json"))) throw new Error("adherence outputs not written");
    return `${expectations.length} checks`;
  } finally {
    fs.rmSync(runRoot, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const value = (flag) => { const index = args.indexOf(flag); return index >= 0 ? args[index + 1] : undefined; };
  const runRoot = value("--run");
  if (!runRoot) {
    process.stderr.write("usage: node evals/thinloop/runner/adherence.mjs --run <run-directory> [--repo <thinloop-checkout>]\n");
    process.exitCode = 2;
  } else {
    try {
      const { reports, summary } = analyzeRun({ runRoot: path.resolve(runRoot), repoDir: path.resolve(value("--repo") ?? pluginRoot) });
      for (const report of reports) {
        const detail = report.status === "BLOCKED" ? report.reason
          : report.installedArm ? `opened ${report.opened}/${report.installed}, referencedOnly ${report.referencedOnly}` : `leak ${report.leaks.length}`;
        process.stdout.write(`${report.status} ${report.runKey}: ${detail}\n`);
      }
      process.stdout.write(`adherence summary: ${JSON.stringify(summary.byCondition)}\n`);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    }
  }
}
