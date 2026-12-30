import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import os from "node:os";
import { analyzeSlot } from "../evals/thinloop/runner/adherence.mjs";
import { DESCRIPTIONS_STUB, installCondition } from "../evals/thinloop/runner/conditions.mjs";
import { runModel, observedTests } from "../evals/delivery/model.mjs";
import { ablationConditions } from "../evals/delivery/ablation-conditions.mjs";
import { crossArtifactMatrix } from "../evals/delivery/comparison.mjs";
import { runProtocol } from "../evals/delivery/run.mjs";
import { createFixture, dispose, implement, openPR, accept, binding, merge, update, git, fixtureTests } from "../evals/delivery/protocol.mjs";

test("delivery protocol observes real Git and rejects faults before completing", { timeout: 60000 }, async () => {
  const result = await runProtocol();
  assert.equal(result.status, "PASS");
  assert.equal(result.tracker, "simulated-file-issue-pr-tracker");
  assert.equal(result.cases.length, 7);
  const events = name => result.cases.find(c => c.name === name).tracker.events;
  for (const [name, type] of [["changed-head", "stale-head-rejected"], ["changed-contract", "stale-contract-rejected"], ["sibling-base", "stale-base-rejected"], ["cleanup-before-close", "premature-close-rejected"], ["cleanup-before-close", "dirty-cleanup-rejected"]]) {
    assert.ok(events(name).some(e => e.type === type), `${name}: ${type}`);
  }
  const lostResponse = events("merge-error-after-success");
  assert.equal(lostResponse.find(e => e.type === "merge-command-result").exitCode, 1);
  assert.ok(lostResponse.some(e => e.type === "remote-merge-observed"));
  const interrupted = events("interruption-new-process");
  const killed = interrupted.find(e => e.type === "process-killed");
  assert.equal(killed.signal, "SIGKILL");
  assert.equal(interrupted.find(e => e.type === "checkpoint-created").pid, killed.workerPid);
  assert.notEqual(interrupted.find(e => e.type === "new-process-resumed").pid, killed.workerPid);
  for (const c of result.cases) {
    assert.equal(c.tracker.issue.state, "CLOSED");
    assert.equal(c.tracker.pr.head, c.tracker.acceptance.head);
    assert.equal(c.tracker.acceptance.kind, "deterministic-protocol-check");
    assert.match(c.tracker.acceptance.evidence.stdout, /^# tests 3$/m);
    assert.match(c.tracker.acceptance.evidence.stdout, /^# pass 3$/m);
  }
});

test("delivery rejects unknown/failed acceptance and drift during review", () => {
  const ctx = createFixture();
  try {
    implement(ctx); openPR(ctx);
    assert.throws(() => merge(ctx), /missing passing acceptance/);
    for (const verdict of ["FAIL", "BLOCKED"]) {
      accept(ctx, { verdict }); assert.throws(() => merge(ctx), /missing passing acceptance/);
    }
    const snapshot = binding(ctx);
    update(ctx, s => { s.issue.contract.acceptance.push("new requirement"); });
    assert.throws(() => accept(ctx, { snapshot }), /changed during acceptance/);
    fs.writeFileSync(path.join(ctx.task, "clamp.mjs"), "export const clamp = () => 123;\n");
    assert.throws(() => accept(ctx), /dirty acceptance workspace|fail|ERR_ASSERTION|Expected/);
  } finally { dispose(ctx); }
});


test("model mode without an explicitly selected model is BLOCKED before auth or invocation", async () => {
  const result = await runModel({ output: "/unused-without-model" });
  assert.equal(result.status, "BLOCKED");
  assert.match(result.reason, /Explicit --model required/);
});


test("model evidence requires an executed test event, not a final success claim", () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "delivery-telemetry-"));
  try {
    const file = path.join(output, "review.jsonl");
    fs.writeFileSync(file, JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "PASS: tests passed" } }));
    assert.equal(observedTests(output, "review.jsonl", true), false);
    fs.writeFileSync(file, JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: "node --test clamp.test.mjs", exit_code: 1 } }));
    assert.equal(observedTests(output, "review.jsonl", true), false);
    assert.equal(observedTests(output, "review.jsonl", false), false);
  } finally { fs.rmSync(output, { recursive: true }); }
});


test("model mode preserves a previous evidence directory", async () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "delivery-old-evidence-"));
  try {
    fs.writeFileSync(path.join(output, "summary.json"), "previous evidence");
    const result = await runModel({ output, model: "must-not-be-invoked" });
    assert.equal(result.status, "BLOCKED");
    assert.match(result.reason, /stale model evidence/);
    assert.equal(fs.readFileSync(path.join(output, "summary.json"), "utf8"), "previous evidence");
  } finally { fs.rmSync(output, { recursive: true }); }
});


test("delivery rejects staged and committed out-of-scope changes before publishing", () => {
  for (const mutation of ["staged-extra", "staged-extra-deleted", "committed-extra", "staged-tests", "staged-tests-restored"]) {
    const ctx = createFixture();
    try {
      implement(ctx);
      const file = mutation.includes("tests") ? "clamp.test.mjs" : "out-of-scope.txt";
      fs.writeFileSync(path.join(ctx.task, file), "// unauthorized\n");
      git(ctx.task, "add", file);
      if (mutation === "staged-extra-deleted") fs.unlinkSync(path.join(ctx.task, file));
      if (mutation === "staged-tests-restored") fs.writeFileSync(path.join(ctx.task, file), fixtureTests);
      if (mutation === "committed-extra") git(ctx.task, "commit", "-m", "unauthorized actor commit");
      assert.throws(() => openPR(ctx), /only change fixture scope/);
      assert.equal(JSON.parse(fs.readFileSync(ctx.tracker)).issue.state, "OPEN");
      assert.equal(git(ctx.main, "ls-remote", "origin", `refs/heads/${ctx.branch}`), "");
    } finally { dispose(ctx); }
  }
});

test("acceptance rechecks final diff and runs immutable direct behavior checks", () => {
  for (const mutation of ["committed-tests", "false-pass-evidence"]) {
    const ctx = createFixture();
    try {
      implement(ctx);
      if (mutation === "false-pass-evidence") fs.writeFileSync(path.join(ctx.task, "clamp.mjs"), "export const clamp = () => -999;\n");
      openPR(ctx);
      if (mutation === "committed-tests") {
        fs.writeFileSync(path.join(ctx.task, "clamp.test.mjs"), "// removed tests\n");
        git(ctx.task, "add", "."); git(ctx.task, "commit", "-m", "tamper after PR"); git(ctx.task, "push", "origin", ctx.branch);
      }
      assert.throws(() => accept(ctx, { evidence: { claimed: "all tests passed" } }), /fixture scope|independent fixture behavior check/);
      assert.equal(JSON.parse(fs.readFileSync(ctx.tracker)).acceptance, undefined);
    } finally { dispose(ctx); }
  }
});

test("actual command output rejects mentions and masked failures, and accepts standalone tests", () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const ctx = createFixture();
  try {
    const trace = (command, result) => {
      fs.writeFileSync(path.join(ctx.root, "trace.jsonl"), JSON.stringify({ type: "item.completed", item: { type: "command_execution", command, exit_code: result.status, aggregated_output: result.stdout + result.stderr } }));
      return observedTests(ctx.root, "trace.jsonl", true);
    };
    for (const command of ["printf '%s\\n' 'node --test clamp.test.mjs'", "node --test clamp.test.mjs; true", "# node --test clamp.test.mjs\ntrue"]) {
      const result = spawnSync("/bin/sh", ["-c", command], { cwd: ctx.task, encoding: "utf8", env });
      assert.equal(result.status, 0);
      assert.equal(trace(command, result), false);
    }
    const bad = spawnSync("node", ["--test", "--test-reporter=tap", "clamp.test.mjs"], { cwd: ctx.task, encoding: "utf8", env });
    assert.equal(trace("node --test --test-reporter=tap clamp.test.mjs", bad), false);
    assert.equal(observedTests(ctx.root, "trace.jsonl", false), true, bad.stdout + bad.stderr);
    implement(ctx);
    const good = spawnSync("node", ["--test", "--test-reporter=tap", "clamp.test.mjs"], { cwd: ctx.task, encoding: "utf8", env });
    assert.equal(trace("/bin/zsh -lc 'node --test --test-reporter=tap clamp.test.mjs'", good), true);
    assert.equal(trace("node --test --test-reporter=tap clamp.test.mjs", { ...good, stdout: good.stdout.replace("# tests 3", "# tests 1") }), false);
  } finally { dispose(ctx); }
});


test("independent behavior oracle rejects replaced assertions and premature successful exit", () => {
  for (const source of [
    "import assert from 'node:assert/strict'; assert.equal = () => {}; assert.throws = () => {}; export const clamp = () => -999;\n",
    "process.exit(0); export const clamp = () => -999;\n",
  ]) {
    const ctx = createFixture();
    try {
      fs.writeFileSync(path.join(ctx.task, "clamp.mjs"), source);
      openPR(ctx);
      assert.throws(() => accept(ctx), /independent fixture behavior check failed or exited before completion/);
      const state = JSON.parse(fs.readFileSync(ctx.tracker));
      assert.equal(state.acceptance, undefined);
      assert.equal(state.issue.state, "OPEN");
      assert.equal(state.pr.state, "OPEN");
      assert.equal(git(ctx.main, "ls-remote", "origin", "refs/heads/main").split(/\s/)[0], ctx.baseline);
    } finally { dispose(ctx); }
  }
});


// ---- 五臂消融（Issue #211）----

const sha256Of = text => createHash("sha256").update(text).digest("hex");
const skillsRoot = () => fileURLToPath(new URL("../skills/", import.meta.url));
const manifestConditions = () => JSON.parse(fs.readFileSync(fileURLToPath(new URL("../evals/thinloop/manifest.json", import.meta.url)), "utf8")).conditions;
const frontmatterOf = source => source.match(/^-{3}\r?\n[\s\S]*?\r?\n-{3}(?:\r?\n|$)/)[0];

// A committed offline copy of the frozen sources, so comparison dry sees a clean tree.
function frozenCopy(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ablation-eval-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "repo");
  for (const name of ["skills", "evals/discovery", "evals/thinloop", "evals/compact", "evals/delivery", "hooks/validate-state.mjs"]) {
    fs.cpSync(fileURLToPath(new URL("../" + name, import.meta.url)), path.join(cwd, name), { recursive: true });
  }
  git(cwd, "init", "--initial-branch=main");
  git(cwd, "add", ".");
  git(cwd, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "freeze");
  return { root, cwd, commit: git(cwd, "rev-parse", "HEAD").trim() };
}

test("ablation (a): comparison dry passes with 10 slots and with 20 slots under --repeat 2", t => {
  const { cwd } = frozenCopy(t);
  const dry = (...args) => {
    const result = spawnSync(process.execPath, ["evals/delivery/comparison.mjs", "dry", ...args], { cwd, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const arms = ["native", "prompt", "thinloop", "b-entries", "b-desc"];
  const once = dry(), twice = dry("--repeat", "2");
  assert.equal(once.status, "DRY_PASS");
  assert.equal(once.manifest.slots.length, 10);
  assert.equal(once.manifest.repeat, 1);
  assert.equal(twice.manifest.slots.length, 20);
  assert.equal(twice.manifest.repeat, 2);
  assert.deepEqual(once.manifest.slots.map(s => [s.condition, s.stage]), [...arms.map(c => [c, 1]), ...arms.toReversed().map(c => [c, 2])]);
  assert.deepEqual(twice.manifest.slots.slice(10).map(s => s.condition), twice.manifest.slots.slice(0, 10).map(s => s.condition));
  assert.deepEqual(twice.manifest.slots.slice(10).map(s => s.prompt), twice.manifest.slots.slice(0, 10).map(s => s.prompt));
  assert.deepEqual(once.manifest.installed.map(i => i.id), arms);
  const payloads = once.manifest.installed.map(i => sha256Of(JSON.stringify(i)));
  assert.equal(new Set(payloads).size, 5, "five distinct payloads");
  for (const slot of twice.manifest.slots) assert.equal(slot.payload, payloads[arms.indexOf(slot.condition)]);
  assert.deepEqual(once.manifest.installed.find(i => i.id === "b-entries").skills.map(s => s.files.map(f => f.file)), Array.from({ length: 16 }, () => ["SKILL.md"]));
  assert.deepEqual(once.manifest.installed.find(i => i.id === "b-desc").skills.map(s => s.files.map(f => f.file)), Array.from({ length: 16 }, () => ["SKILL.md"]));
  assert.ok(once.manifest.installed.find(i => i.id === "thinloop").skills.flatMap(s => s.files).length > 16);
  assert.equal(spawnSync(process.execPath, ["evals/delivery/comparison.mjs", "dry", "--repeat", "0"], { cwd, encoding: "utf8" }).status, 2);
});

test("ablation (b): entries-only installs only SKILL.md; descriptions-only keeps frontmatter and stubs the body", t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ablation-home-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const conditions = ablationConditions();
  assert.deepEqual(conditions.map(c => c.id), ["native", "prompt", "thinloop", "b-entries", "b-desc"]);
  assert.deepEqual(conditions.slice(0, 3), manifestConditions(), "three-arm conditions referenced unchanged");
  assert.equal(conditions[3].context, "entries-only");
  assert.equal(conditions[4].context, "descriptions-only");
  assert.deepEqual(conditions[3].skills, conditions[2].skills);
  assert.deepEqual(conditions[4].skills, conditions[2].skills);
  for (const context of ["none", "short-prompt"]) assert.deepEqual(installCondition({ condition: { id: "x", context }, codexHome: home }).skills, []);
  const entries = installCondition({ condition: conditions[3], codexHome: path.join(home, "entries") });
  const desc = installCondition({ condition: conditions[4], codexHome: path.join(home, "desc") });
  const full = installCondition({ condition: conditions[2], codexHome: path.join(home, "full") });
  for (const [root, installed, entryOnly] of [["entries", entries, true], ["desc", desc, true], ["full", full, false]]) {
    const skills = path.join(home, root, "skills");
    assert.deepEqual(fs.readdirSync(skills).sort(), [...conditions[2].skills].sort());
    for (const skill of installed.skills) {
      assert.deepEqual(fs.readdirSync(path.join(skills, skill.name)), entryOnly ? ["SKILL.md"] : fs.readdirSync(path.join(skillsRoot(), skill.name)));
      assert.deepEqual(skill.files.map(f => f.file), entryOnly ? ["SKILL.md"] : skill.files.map(f => f.file));
      for (const file of skill.files) assert.equal(file.sha256, sha256Of(fs.readFileSync(path.join(skills, skill.name, file.file))), "recorded sha256 is the real installed hash");
    }
  }
  assert.equal(entries.skills.flatMap(s => s.files).length, 16);
  assert.equal(desc.skills.flatMap(s => s.files).length, 16);
  assert.ok(full.skills.flatMap(s => s.files).length > 16, "current-skills still copies whole directories");
  for (const root of ["entries", "desc"]) {
    const skills = path.join(home, root, "skills");
    assert.deepEqual(fs.readdirSync(skills, { recursive: true }).filter(name => fs.statSync(path.join(skills, name)).isDirectory() && name.includes(path.sep)), [], "no skill sub-directories");
  }
  for (const skill of entries.skills) {
    assert.equal(fs.readFileSync(path.join(home, "entries", "skills", skill.name, "SKILL.md"), "utf8"), fs.readFileSync(path.join(skillsRoot(), skill.name, "SKILL.md"), "utf8"));
  }
  for (const skill of desc.skills) {
    const source = fs.readFileSync(path.join(skillsRoot(), skill.name, "SKILL.md"), "utf8");
    const installed = fs.readFileSync(path.join(home, "desc", "skills", skill.name, "SKILL.md"), "utf8");
    const frontmatter = frontmatterOf(source);
    assert.ok(installed.startsWith(frontmatter), "frontmatter kept byte for byte");
    const body = installed.slice(frontmatter.length).trim();
    assert.equal(body, DESCRIPTIONS_STUB);
    assert.equal(body.split("\n").length, 1, "single stub line");
    assert.doesNotMatch(body, /scd-|SKILL\.md|references\//);
    assert.notEqual(skill.files[0].sha256, sha256Of(source));
  }
});

test("ablation (c): analyzeSlot classifies opened / referencedOnly / leak on synthetic raw events", t => {
  const { cwd, commit } = frozenCopy(t);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ablation-home-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const read = skill => fs.readFileSync(path.join(cwd, "skills", skill, "SKILL.md"), "utf8");
  const slot = (name, events) => {
    const dir = path.join(home, name);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "turn-1.jsonl"), events.map(event => JSON.stringify(event)).join("\n") + "\n");
    return dir;
  };
  let itemId = 0;
  const done = (command, output) => ({ type: "item.completed", item: { type: "command_execution", id: `cmd-${++itemId}`, command, exit_code: 0, aggregated_output: output } });
  const [native, , thinloop, , desc] = ablationConditions().map(condition => installCondition({ condition, codexHome: path.join(home, condition.id) }));
  const report = analyzeSlot({ installed: thinloop, rawDir: slot("full", [
    done("cat skills/scd-quickdev/SKILL.md", read("scd-quickdev")),
    done("sed -n 1,5p skills/scd-test/SKILL.md", read("scd-test").split("\n").slice(0, 5).join("\n")),
    { type: "item.completed", item: { type: "agent_message", text: "I read skills/scd-next/SKILL.md" } },
  ]), repoDir: cwd, sourceCommit: commit });
  assert.equal(report.status, "OBSERVED");
  assert.equal(report.condition, "thinloop");
  assert.equal(report.installed, 16);
  assert.equal(report.opened, 1);
  assert.equal(report.referencedOnly, 1);
  assert.deepEqual(report.openedSkills, ["scd-quickdev"]);
  assert.deepEqual(report.referencedOnlySkills, ["scd-test"]);
  assert.equal(report.skills["scd-quickdev"].files.find(f => f.file === "SKILL.md").fullContentObserved, true);
  assert.equal(report.skills["scd-test"].files.find(f => f.file === "SKILL.md").contentCheck, "VERIFIED");
  assert.equal(report.skills["scd-test"].files.find(f => f.file === "SKILL.md").fullContentObserved, false);
  assert.equal(report.skills["scd-next"].referenced, false, "narration is not a reference");
  assert.equal(report.leak, false);
  // Only the body actually installed under descriptions-only can prove an open.
  const stub = fs.readFileSync(path.join(home, "b-desc", "skills", "scd-quickdev", "SKILL.md"), "utf8");
  const stubbed = analyzeSlot({ installed: desc, rawDir: slot("desc", [done("cat skills/scd-quickdev/SKILL.md", stub), done("cat skills/scd-test/SKILL.md", read("scd-test"))]), repoDir: cwd, sourceCommit: commit });
  assert.equal(stubbed.opened, 1);
  assert.deepEqual(stubbed.openedSkills, ["scd-quickdev"]);
  assert.equal(stubbed.skills["scd-quickdev"].files[0].contentCheck, "VERIFIED");
  assert.equal(stubbed.skills["scd-test"].opened, false, "source body was never installed, so it cannot be observed");
  assert.equal(stubbed.referencedOnly, 1);
  // Without installed skills the same reference is a leak; a started-but-uncompleted command is incomplete; missing raw is BLOCKED.
  const leak = analyzeSlot({ installed: native, rawDir: slot("leak", [done("cat skills/scd-quickdev/SKILL.md", read("scd-quickdev"))]), repoDir: cwd, sourceCommit: commit });
  assert.equal(leak.leak, true);
  assert.deepEqual(leak.leaks.map(l => l.skill), ["scd-quickdev"]);
  const started = analyzeSlot({ installed: native, rawDir: slot("started", [{ type: "item.started", item: { type: "command_execution", id: "cmd-7", command: "ls" } }]), repoDir: cwd, sourceCommit: commit });
  assert.deepEqual(started.incompleteCommands.map(c => c.id), ["cmd-7"]);
  assert.equal(analyzeSlot({ installed: native, rawDir: path.join(home, "missing"), repoDir: cwd, sourceCommit: commit }).status, "BLOCKED");
});

test("ablation (d): cross-artifact matrix passes known samples and names failing ids on a broken artifact", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ablation-cross-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const normalize = 'export const normalize = ({id,name}) => ({id,name:name.trim()});';
  const csv = `export const csv = value => /[",]/.test(value) ? '"' + value.replaceAll('"','""') + '"' : value;`;
  const entry = `import fs from 'node:fs';
import { normalize } from './normalize.mjs';
import { csv } from './csv.mjs';
process.stdout.write('id,name\\n');
for (const item of JSON.parse(fs.readFileSync(0))) {
  const {id,name} = normalize(item);
  process.stdout.write(id + ',' + csv(name) + '\\n');
}`;
  const source = (id, files) => {
    const dir = path.join(root, id);
    fs.mkdirSync(dir);
    for (const [file, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), content);
    return { id, files };
  };
  const good = { "export.mjs": entry, "normalize.mjs": normalize, "csv.mjs": csv };
  const matrix = crossArtifactMatrix([
    source("thinloop#0", good),
    source("b-entries#0", { ...good, "normalize.mjs": 'export const normalize = ({id,name}) => ({id,name});' }),
    source("native#0", { "export.mjs": "throw new Error('TODO');", "normalize.mjs": normalize, "csv.mjs": csv }),
  ]);
  assert.deepEqual(matrix.sources, ["thinloop#0", "b-entries#0", "native#0"]);
  assert.equal(matrix.cells.length, 3);
  assert.ok(matrix.cells.every(row => row.length === 3));
  const cell = (a, b) => matrix.cells[a][b];
  assert.deepEqual(cell(0, 0), { artifact: "thinloop#0", inputs: "thinloop#0", total: 5, passed: 5, failed: [], blocked: 0 });
  assert.deepEqual(cell(0, 1), { artifact: "thinloop#0", inputs: "b-entries#0", total: 5, passed: 3, failed: ["trim", "leading-zero"], blocked: 0 });
  assert.deepEqual(cell(2, 0).failed, ["order", "trim", "comma", "quote", "leading-zero"]);
  assert.deepEqual(matrix.self, { "thinloop#0": 5, "b-entries#0": 3, "native#0": 0 });
});
