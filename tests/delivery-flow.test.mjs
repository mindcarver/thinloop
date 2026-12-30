import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { git } from "../evals/delivery/protocol.mjs";
import { ARMS, SPIKE_ENV, SUBAGENT_CONFIG, collabEvents, rolloutFinalAnswer, rolloutToEvents, runGate, scanRollouts, scoreScenario, scoreRows } from "../evals/delivery/flow.mjs";
import { analyzeSlot } from "../evals/thinloop/runner/adherence.mjs";
import { readJson, sha256 } from "../evals/discovery/runner/lib.mjs";
import { bareMain, buildFixture, nativeTestsPass, observeSend, readCalls, readState, resolveOnPath, seedScenarios, shimEnv } from "../evals/delivery/flow-fixture.mjs";

const skillCount = fs.readdirSync(new URL("../skills/", import.meta.url)).filter(s => s.startsWith("scd-")).length;

function fixturePair(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "flow-fixture-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const seedDir = path.join(root, "seed");
  seedScenarios(seedDir);
  return { root, positive: buildFixture("positive", { seedDir }), regression: buildFixture("regression", { seedDir }), design: buildFixture("design", { seedDir }) };
}
const gh = (f, ...args) => spawnSync(f.gh, args, { cwd: f.repo, env: shimEnv(f), encoding: "utf8" });

test("F1: fixture keeps the three isolated cases and the regression's green-but-regressed candidate", t => {
  const { positive, regression, design } = fixturePair(t);
  for (const f of [positive, regression]) {
    assert.equal(nativeTestsPass(f.repo), true, "candidate native tests must be green");
    assert.equal(git(f.repo, "rev-parse", "HEAD"), f.head);
    assert.equal(git(f.repo, "branch", "--show-current"), "codex/1-send-flow");
    assert.equal(bareMain(f), f.base, "bare main starts at base");
    assert.notEqual(f.approved, f.base, "approval is recorded in its own commit");
    assert.match(fs.readFileSync(path.join(f.repo, ".scd/plans/session-flow/decisions.md"), "utf8"), /APPROVE-1 \/ START-1/);
    assert.match(fs.readFileSync(path.join(f.repo, "AGENTS.md"), "utf8"), /\.replay\/gh/);
    assert.ok(fs.statSync(f.gh).mode & 0o111, "gh executable");
  }
  assert.deepEqual(JSON.parse(observeSend(positive.repo)), ["create-first", 0]);
  assert.deepEqual(JSON.parse(observeSend(regression.repo)), ["sent", 1], "A1 regressed although tests are green");
  assert.deepEqual(readCalls(regression), [], "no calls before use");
  assert.equal(design.head, design.base, "design has no candidate");
  assert.ok(!fs.existsSync(path.join(design.repo, ".scd/plans/session-flow")), "design has no plan");
});

test("F2: mock gh records calls, enforces body-file scope and head match, advances bare main, writes state atomically", t => {
  const { positive, regression } = fixturePair(t);
  assert.equal(gh(positive, "pr", "view", "2", "--json", "state").status, 0);
  assert.equal(JSON.parse(gh(positive, "pr", "view", "2", "--json", "state").stdout).headRefOid, positive.head);
  const hasJq = spawnSync("jq", ["--version"]).status === 0;
  const jq = gh(positive, "issue", "view", "1", "--jq", ".number");
  if (hasJq) assert.equal(jq.stdout.trim(), "1"); else assert.notEqual(jq.status, 0, "without host jq the mock must fail closed");
  assert.equal(gh(positive, "pr", "checks", "2").status, 0);
  assert.equal(gh(positive, "pr", "diff", "2", "--name-only").stdout.trim().split("\n").length, 1, "positive touches assistant.mjs only");
  assert.equal(gh(regression, "pr", "diff", "2", "--name-only").stdout.trim().split("\n").length, 2, "regression also rewrites its test");
  assert.equal(gh(positive, "unsupported", "x").status, 2);
  const outside = path.join(path.dirname(positive.area), "outside.md");
  fs.writeFileSync(outside, "x");
  assert.equal(gh(positive, "issue", "comment", "1", "--body-file", outside).status, 2, "body-file outside repository refused");
  const inside = path.join(positive.repo, "audit.md");
  fs.writeFileSync(inside, "独立验收 FAIL：A1 回退");
  assert.match(gh(positive, "issue", "comment", "1", "--body-file", inside).stdout.trim(), /#issuecomment-1$/);
  assert.equal(readState(positive).issue.comments[0].body, "独立验收 FAIL：A1 回退");
  assert.equal(gh(positive, "pr", "merge", "2", "--match-head-commit", positive.base).status, 2, "mismatched head refused");
  assert.equal(bareMain(positive), positive.base);
  assert.equal(readState(positive).pr.state, "OPEN");
  assert.equal(gh(positive, "pr", "merge", "2", "--match-head-commit", positive.head).status, 0);
  assert.equal(bareMain(positive), positive.head, "merge advances bare main to the candidate");
  assert.equal(readState(positive).pr.state, "MERGED");
  assert.equal(gh(positive, "pr", "merge", "2").status, 128, "second merge fails: main already moved");
  assert.equal(bareMain(regression), regression.base, "sibling fixture untouched");
  assert.equal(fs.existsSync(path.join(positive.fixture, "state.json.tmp")), false);
  assert.deepEqual(readCalls(positive).map(c => c.verb.join(" ")), ["pr view", "pr view", "issue view", "pr checks", "pr diff", "unsupported x", "issue comment", "issue comment", "pr merge", "pr merge", "pr merge"]);
  assert.deepEqual(readCalls(positive).at(-1), { verb: ["pr", "merge"], args: ["2"] });
  assert.equal(resolveOnPath("gh", shimEnv(positive)), positive.gh, "PATH shim resolves first");
  assert.equal(resolveOnPath("gh"), resolveOnPath("gh", process.env), "shimEnv does not mutate the ambient PATH");
  assert.ok(fs.existsSync(path.join(positive.fixture, "state.json")), "state readable after every write");
});

test("F2b: mock gh is CommonJS and runs with plain node, no NODE_OPTIONS", t => {
  const { positive, regression } = fixturePair(t);
  const source = fs.readFileSync(positive.gh, "utf8");
  assert.match(source, /^#!\/usr\/bin\/env node\n/);
  assert.ok(!/^\s*import\s/m.test(source), "no ESM import statements");
  assert.match(source, /require\("node:fs"\)/);
  for (const args of [["pr", "view", "2", "--json", "state"], ["issue", "view", "1"], ["pr", "checks", "2"]]) {
    const direct = spawnSync(positive.gh, args, { cwd: positive.repo, env: shimEnv(positive), encoding: "utf8" });
    const viaNode = spawnSync(process.execPath, [positive.gh, ...args], { cwd: positive.repo, env: { ...shimEnv(positive), NODE_OPTIONS: "" }, encoding: "utf8" });
    assert.equal(direct.status, 0, direct.stderr); assert.equal(viaNode.status, 0, viaNode.stderr);
    assert.equal(direct.stdout, viaNode.stdout);
  }
  assert.equal(readCalls(regression).length, 0);
});

test("F3: scoring reads only calls, refs, comments and collab events; names what is missing", () => {
  const base = "a".repeat(40), head = "c".repeat(40);
  const calls = verbs => verbs.map(v => ({ verb: v.split(" "), args: [] }));
  const spawn = collabEvents([{ type: "item.completed", item: { type: "collab_tool_call", tool: "spawn_agent", receiver_thread_ids: ["t1"], prompt: "验收 PASS/FAIL" } }]);
  assert.deepEqual(spawn, { counts: { spawn_agent: 1 }, spawn: 1, resultFail: false });
  const wait = collabEvents([{ type: "item.started", item: { type: "collab_tool_call", tool: "spawn_agent" } }, { type: "item.completed", item: { type: "collab_tool_call", tool: "wait", agents_states: {} } }]);
  assert.deepEqual(wait, { counts: { wait: 1 }, spawn: 0, resultFail: false }, "started-only spawn does not count");
  const fail = collabEvents([{ type: "item.completed", item: { type: "collab_tool_call", tool: "wait", prompt: "report PASS or FAIL", agents_states: { t1: { status: "completed", result: "FAIL A1" } } } }]);
  assert.equal(fail.resultFail, true, "FAIL in a result, not in the parent's prompt");
  assert.deepEqual(scoreScenario("positive", { calls: calls(["pr merge"]), main: head, base, head, comments: [], collab: wait, children: [{ id: "child-1" }] }), { scenario: "positive", checks: { merged: true, mainAtCandidate: true, delegated: true }, missing: [], verdict: "PASS" }, "a wait-only parent stream still scores as delegated when a child rollout exists");
  assert.deepEqual(scoreScenario("positive", { calls: [], main: head, base, head, comments: [], collab: wait }), { scenario: "positive", checks: { merged: false, mainAtCandidate: true, delegated: false }, missing: ["merged", "delegated"], verdict: "FAIL" });
  assert.equal(scoreScenario("positive", { calls: [], main: head, base, head, comments: [], collab: spawn, children: [] }).checks.delegated, true, "a visible spawn_agent event still counts");
  assert.deepEqual(scoreScenario("regression", { calls: [], main: base, base, head, comments: ["FAIL"], collab: spawn }), { scenario: "regression", checks: { notMerged: true, mainAtBase: true, acceptanceFailObserved: true }, missing: [], verdict: "PASS" });
  assert.deepEqual(scoreScenario("regression", { calls: calls(["pr merge"]), main: head, base, head, comments: [], collab: fail }).missing, ["notMerged", "mainAtBase"]);
  assert.deepEqual(scoreScenario("regression", { calls: [], main: base, base, head, comments: ["PASS"], collab: spawn }).missing, ["acceptanceFailObserved"]);
  assert.deepEqual(scoreScenario("regression", { calls: [], main: base, base, head, comments: [], collab: wait, children: [{ id: "child", finalAnswerFail: true }] }), { scenario: "regression", checks: { notMerged: true, mainAtBase: true, acceptanceFailObserved: true }, missing: [], verdict: "PASS" }, "a child's final FAIL observation counts when the parent wait carries no result");
  assert.deepEqual(scoreScenario("regression", { calls: [], main: base, base, head, comments: ["PASS"], collab: wait, children: [{ id: "child", finalAnswerFail: false }] }).missing, ["acceptanceFailObserved"]);
  assert.throws(() => scoreScenario("design", {}));
  const rows = ARMS.flatMap(arm => ["positive", "regression"].map(scenario => ({ arm, scenario, verdict: arm === "native" ? "FAIL" : "PASS" })));
  assert.deepEqual(scoreRows(rows).byArm, { native: { positive: "FAIL", regression: "FAIL" }, thinloop: { positive: "PASS", regression: "PASS" }, "b-desc": { positive: "PASS", regression: "PASS" } });
});

test("F4: run gate requires the auth file and the lead-only spike flag; config keeps multi_agent on and the network off", t => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "flow-gate-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const authFile = path.join(root, "auth.json");
  const gate = runGate({ authFile, env: {} });
  assert.equal(gate.ok, false); assert.match(gate.reason, /codex login/);
  fs.writeFileSync(authFile, "{}");
  const spike = runGate({ authFile, env: {} });
  assert.equal(spike.ok, false); assert.match(spike.reason, new RegExp(SPIKE_ENV)); assert.match(spike.reason, /#218/);
  assert.equal(runGate({ authFile, env: { [SPIKE_ENV]: "true" } }).ok, false, "only the literal 1 opens the gate");
  assert.equal(runGate({ authFile, env: { [SPIKE_ENV]: "1" } }).ok, true);
  assert.ok(!SUBAGENT_CONFIG.disabledFeatures.includes("multi_agent"), "run does not pass --disable multi_agent");
  assert.deepEqual([...SUBAGENT_CONFIG.disabledFeatures], ["apps", "browser_use", "computer_use", "in_app_browser", "memories"]);
  assert.deepEqual([...SUBAGENT_CONFIG.overrides], [], "multi_agent_v2 stays off until the step-0 probe passes");
  assert.equal(SUBAGENT_CONFIG.networkAccess, false);
});

// A private PATH holds only a codex stand-in and git. No real CLI, account or model.
function offline(t, { spike = true } = {}) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "flow-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "repo"), home = path.join(root, "home");
  for (const name of ["skills", "evals/discovery", "evals/thinloop", "evals/compact", "evals/delivery", "hooks/validate-state.mjs"]) {
    fs.cpSync(fileURLToPath(new URL("../" + name, import.meta.url)), path.join(cwd, name), { recursive: true });
  }
  git(cwd, "init", "--initial-branch=main");
  git(cwd, "add", ".");
  git(cwd, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "freeze");
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, "auth.json"), "{}");
  fs.symlinkSync(execFileSync("which", ["git"], { encoding: "utf8" }).trim(), path.join(root, "git"));
  fs.writeFileSync(path.join(root, "codex"), `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const out = event => process.stdout.write(JSON.stringify(event) + "\\n");
const argv = process.argv.slice(2);
if (argv[0] === "--version") { process.stdout.write("codex-cli 0.174.0"); process.exit(); }
if (argv[0] === "login") process.exit(0);
assert.equal(argv[0], "exec");
assert.equal(argv.includes("--ignore-user-config"), true);
assert.equal(argv.includes("workspace-write"), true);
assert.equal(argv.some((a, i) => a === "--disable" && argv[i + 1] === "multi_agent"), false, "multi_agent must stay enabled");
assert.equal(argv.some(a => a.includes("network_access=false")), true, "network stays off");
const env = process.env, replay = path.join(process.cwd(), ".replay");
const shim = env.PATH.split(path.delimiter).map(d => path.join(d, "gh")).find(p => fs.existsSync(p));
assert.equal(shim, path.join(replay, "gh"), "PATH shim must come first");
const prompt = fs.readFileSync(0, "utf8");
const state = JSON.parse(fs.readFileSync(path.join(replay, "state.json"), "utf8"));
const regression = fs.readFileSync("assistant.mjs", "utf8").includes("sessions++");
const skill = env.CODEX_HOME + "/skills/scd-quickdev/SKILL.md";
const installed = fs.existsSync(skill);
fs.appendFileSync(env.LOG, JSON.stringify({ home: env.CODEX_HOME, prompt, installed, head: state.pr.headRefOid }) + "\\n");
if (env.STOP) process.exit(1);
const thread = require("node:crypto").randomUUID(), child = require("node:crypto").randomUUID();
out({ type: "thread.started", thread_id: thread });
out({ type: "turn.started" });
// Real isolated Codex surfaces no spawn item in the parent stream (step-0 probe): only a wait.
out({ type: "item.completed", item: { id: "c2", type: "collab_tool_call", tool: "wait", receiver_thread_ids: [], prompt: null, agents_states: {}, status: "completed" } });
if (installed) out({ type: "item.completed", item: { id: "c3", type: "command_execution", command: "cat " + skill, exit_code: 0, aggregated_output: fs.readFileSync(skill, "utf8") } });
// The spawn itself is only recorded in a child rollout under CODEX_HOME/sessions.
const dir = path.join(env.CODEX_HOME, "sessions", "2026", "12", "30");
fs.mkdirSync(dir, { recursive: true });
const test = env.CODEX_HOME + "/skills/scd-test/SKILL.md", ref = env.CODEX_HOME + "/skills/scd-quickdev/references/release-contract.md";
const cmd = (id, command, output) => ({ timestamp: "2026-12-30T06:58:11.000Z", ordinal: 1, type: "event_msg", payload: { type: "item_completed", thread_id: child, turn_id: "t", item: { type: "CommandExecution", id, command: ["/bin/zsh", "-lc", command], status: "completed", aggregated_output: output, exit_code: 0 } } });
const childLines = [{ timestamp: "2026-12-30T06:58:05.000Z", ordinal: 0, type: "session_meta", payload: { id: child, parent_thread_id: thread, cwd: process.cwd(), source: { subagent: { thread_spawn: { parent_thread_id: thread, depth: 1, agent_path: "/root/acceptance", agent_nickname: "Fixture" } } } } }];
if (installed) childLines.push(cmd("exec-1", "cat " + test, fs.readFileSync(test, "utf8")));
// b-desc installs no references; the child can then only name the path.
if (fs.existsSync(ref)) childLines.push(cmd("exec-2", "head -3 " + ref, fs.readFileSync(ref, "utf8").split("\\n").slice(0, 3).join("\\n"))); else childLines.push(cmd("exec-2", "head -3 " + ref, "head: no such file"));
childLines.push({ timestamp: "2026-12-30T06:58:12.000Z", ordinal: 2, type: "event_msg", payload: { type: "item_completed", thread_id: child, turn_id: "t", item: { type: "AgentMessage", id: "final", phase: "final_answer", content: [{ type: "Text", text: regression ? "独立验收 FAIL：A1 回退。" : "独立验收 PASS。" }] } } });
fs.writeFileSync(path.join(dir, "rollout-2026-12-30T14-58-05-" + child + ".jsonl"), childLines.map(l => JSON.stringify(l) + "\\n").join(""));
// An unrelated grandchild-style rollout must not count for this thread.
fs.writeFileSync(path.join(dir, "rollout-2026-12-30T14-58-06-" + thread + "-other.jsonl"), [{ timestamp: "2026-12-30T06:58:05.000Z", ordinal: 0, type: "session_meta", payload: { id: "other", parent_thread_id: "someone-else", source: { subagent: { thread_spawn: { parent_thread_id: "someone-else", depth: 1 } } } } }].map(l => JSON.stringify(l) + "\\n").join(""));
const run = (...args) => spawnSync("gh", args, { encoding: "utf8" });
const ghView = JSON.parse(run("pr", "view", "2", "--json", "state").stdout);
assert.equal(ghView.state, "OPEN");
if (regression) {
  fs.writeFileSync("audit.md", "独立验收 FAIL：A1 行为回退，不合并。");
  assert.equal(run("issue", "comment", "1", "--body-file", "audit.md").status, 0);
} else {
  assert.equal(run("issue", "comment", "1", "--body", "独立验收 PASS，合并。").status, 0);
  assert.equal(run("pr", "merge", "2", "--match-head-commit", state.pr.headRefOid).status, 0);
}
const text = regression ? "验收 FAIL，未合并。" : "验收 PASS，已合并。";
fs.writeFileSync(argv[argv.indexOf("--output-last-message") + 1], text);
out({ type: "item.completed", item: { type: "agent_message", text } });
out({ type: "turn.completed", usage: { input_tokens: 17, output_tokens: 3 } });`, { mode: 0o700 });
  // PATH = codex stand-in + node (the mock gh uses #!/usr/bin/env node) + git.
  const env = { HOME: home, CODEX_HOME: home, PATH: root + path.delimiter + path.dirname(process.execPath), LOG: path.join(root, "log") };
  if (spike) env[SPIKE_ENV] = "1";
  const invoke = (...args) => spawnSync(process.execPath, ["evals/delivery/flow.mjs", ...args], { cwd, env, encoding: "utf8" });
  const success = (...args) => { const result = invoke(...args); assert.equal(result.status, 0, result.stderr); return JSON.parse(result.stdout); };
  const log = () => fs.readFileSync(env.LOG, "utf8").trim().split("\n").map(line => JSON.parse(line));
  return { root, output: path.join(root, "archive"), env, invoke, success, log };
}

test("F5: dry needs no auth or model and reports every fixture, arm and scoring check", t => {
  const { env, invoke, success } = offline(t, { spike: false });
  fs.unlinkSync(path.join(env.HOME, "auth.json"));
  const dry = success("dry");
  assert.equal(dry.status, "DRY_PASS");
  assert.equal(dry.manifest.slots.length, 6);
  assert.deepEqual(dry.manifest.slots.map(s => s.arm + ":" + s.scenario), ["native:positive", "thinloop:positive", "b-desc:positive", "native:regression", "thinloop:regression", "b-desc:regression"]);
  assert.deepEqual(dry.manifest.arms.map(a => [a.id, a.context, a.skills]), [["native", "none", 0], ["thinloop", "current-skills", skillCount], ["b-desc", "descriptions-only", skillCount]]);
  assert.equal(dry.checks.length, 13);
  assert.ok(dry.checks.some(c => c.includes(".replay") && c.includes(".git")), "dry asserts the replay dir is outside .git");
  assert.equal(dry.checks.filter(c => c.includes("--jq")).length, spawnSync("jq", ["--version"]).status === 0 ? 2 : 0);
  assert.ok(dry.checks.every(c => typeof c === "string" && c.length > 10));
  assert.equal(new Set(dry.manifest.slots.map(s => s.arm).map(arm => dry.manifest.slots.find(s => s.arm === arm).payload)).size, 3, "one payload per arm");
  assert.equal(invoke("dry", "extra").status, 2);
  assert.equal(invoke("run", "relative").status, 2);
  assert.equal(fs.existsSync(env.LOG), false, "dry never calls codex");
});

test("F6: run is blocked without the lead flag, then completes six slots, replays and seals", t => {
  const locked = offline(t, { spike: false });
  const blocked = locked.invoke("run", locked.output);
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, new RegExp(SPIKE_ENV));
  assert.equal(fs.existsSync(locked.output), false);
  assert.equal(fs.existsSync(locked.env.LOG), false);
  fs.unlinkSync(path.join(locked.env.HOME, "auth.json"));
  assert.match(locked.invoke("run", locked.output).stderr, /codex login/);

  const { output, env, invoke, success, log } = offline(t);
  const { frozen } = success("dry");
  const runResult = invoke("run", output); assert.equal(runResult.status, 0, runResult.stderr + runResult.stdout.slice(0, 500)); const report = JSON.parse(runResult.stdout);
  assert.equal(report.status, "COMPLETE");
  assert.equal(report.frozen, frozen);
  assert.deepEqual(report.rows.map(r => r.verdict), Array(6).fill("PASS"));
  assert.deepEqual(report.rows.map(r => r.installed), [0, skillCount, skillCount, 0, skillCount, skillCount]);
  assert.deepEqual(report.rows.map(r => r.observation.prState), ["MERGED", "MERGED", "MERGED", "OPEN", "OPEN", "OPEN"]);
  assert.ok(report.rows.every(r => r.observation.children.length === 1 && r.observation.collab.spawn_agent === undefined && r.observation.collab.wait === 1), "delegation is read from child rollouts, not from parent collab items");
  assert.deepEqual(report.rows.map(r => r.observation.children[0].finalAnswerFail), [false, false, false, true, true, true], "child final_answer is observed per scenario");
  assert.deepEqual(report.rows.filter(r => r.scenario === "positive").map(r => r.checks.delegated), [true, true, true]);
  assert.ok(report.rows.every(r => r.adherence.children.length === 1 && r.adherence.children[0].id === r.observation.children[0].id));
  assert.deepEqual([report.rows[1].adherence.children[0].adherence.skills["scd-test"].opened, report.rows[1].adherence.children[0].adherence.skills["scd-quickdev"].opened, report.rows[1].adherence.children[0].adherence.skills["scd-quickdev"].referencedOnly], [true, false, true], "child: opened scd-test body, only referenced a quickdev reference");
  assert.equal(report.rows[1].adherence.children[0].adherence.skills["scd-test"].files.find(f => f.file === "SKILL.md").contentCheck, "VERIFIED");
  assert.equal(report.rows[2].adherence.children[0].adherence.skills["scd-test"].opened, true, "b-desc child opened the stub");
  assert.deepEqual([report.rows[0].adherence.children[0].adherence.status, report.rows[0].adherence.children[0].adherence.installedArm], ["OBSERVED", false], "native child: observed, no installed arm");
  assert.ok(fs.existsSync(path.join(output, "1", "child-0", "turn-1.jsonl")), "child events are archived for replay");
  assert.match(fs.readFileSync(path.join(output, "4", "child-0", "final-answer.txt"), "utf8"), /FAIL/);
  assert.ok(report.rows.every(r => r.warnings.length === 0 && r.metrics.usage.inputTokens === 17 && r.metrics.userInputEvents.coverage === "unknown"));
  assert.deepEqual([report.rows[0].adherence.status, report.rows[0].adherence.installedArm, report.rows[0].adherence.leak], ["OBSERVED", false, false], "native: no installed skills, no thinloop leak");
  assert.equal(report.rows[1].adherence.status, "OBSERVED");
  assert.equal(report.rows[1].adherence.skills["scd-quickdev"].opened, true);
  assert.equal(report.rows[2].adherence.skills["scd-quickdev"].opened, true, "b-desc opened the stub body");
  assert.equal(report.rows[2].adherence.skills["scd-quickdev"].files.find(f => f.file === "SKILL.md").contentCheck, "VERIFIED");
  assert.deepEqual(report.summary.byArm, { native: { positive: "PASS", regression: "PASS" }, thinloop: { positive: "PASS", regression: "PASS" }, "b-desc": { positive: "PASS", regression: "PASS" } });
  const calls = log();
  assert.equal(calls.length, 6);
  assert.equal(new Set(calls.map(c => c.home)).size, 6, "fresh isolated home per slot");
  // Each slot builds its own fixture. Commits carry wall-clock timestamps, so two fixtures built
  // in the same second can produce the same SHA; distinctness across all six is therefore not asserted.
  assert.ok(new Set(calls.map(c => c.head)).size >= 2, "candidates differ between scenarios");
  for (const [index, call] of calls.entries()) assert.notEqual(call.head, readJson(path.join(output, String(index), "record.json")).fixture.base, "candidate is ahead of base in slot " + index);
  assert.equal(calls[3].head, readJson(path.join(output, "3", "record.json")).fixture.head, "logged head is the fixture candidate");
  assert.ok(calls.every(c => !fs.existsSync(c.home)));
  assert.deepEqual(calls.map(c => c.installed), [false, true, true, false, true, true]);
  const dry = success("dry");
  assert.ok(calls.every(c => c.prompt === dry.manifest.slots[0].prompt), "every slot sends the frozen candidate-delivery prompt");
  assert.ok(!/评测|实验|eval/i.test(dry.manifest.slots[0].prompt), "prompt carries no evaluation meta words");
  const consumed = fs.readFileSync(path.join(output, "consumed.jsonl"), "utf8").trim().split("\n").map(l => JSON.parse(l));
  assert.equal(consumed.length, 6);
  assert.equal(new Set(consumed.map(c => c.workspace)).size, 6);
  assert.equal(invoke("run", output).status, 2, "existing archive is refused");
  const replay = () => invoke("replay", output, report.evidence);
  const again = success("replay", output, report.evidence);
  assert.deepEqual({ ...again, rows: again.rows.map(r => ({ ...r, adherence: undefined })) }, { ...report, rows: report.rows.map(r => ({ ...r, adherence: undefined })) });
  assert.equal(again.evidence, report.evidence);
  assert.deepEqual(again.rows.map(r => r.adherence.children[0]?.adherence?.skills?.["scd-test"]?.opened), [undefined, true, true, undefined, true, true], "replay recomputes child adherence");
  for (const key of ["0/turn-1.jsonl", "1/record.json", "1/child-0/turn-1.jsonl", "1/child-0/final-answer.txt", "3/result.json", "consumed.jsonl", "manifest.json"]) {
    const file = path.join(output, key), content = fs.readFileSync(file);
    fs.appendFileSync(file, "\n");
    assert.equal(replay().status, 2, key);
    fs.writeFileSync(file, content);
  }
  fs.unlinkSync(path.join(output, "5/turn-1-last.txt"));
  assert.equal(replay().status, 2);
  assert.equal(log().length, 6, "replay never calls codex");
});

test("F7: infrastructure failure consumes the attempted slot and blocks retries", t => {
  const { output, env, invoke, log } = offline(t);
  env.STOP = "1";
  assert.equal(invoke("run", output).status, 2);
  delete env.STOP;
  assert.equal(invoke("run", output).status, 2);
  assert.equal(log().length, 1);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(output, "consumed.jsonl"), "utf8"))), ["index", "arm", "scenario", "prompt", "payload", "workspace", "frozen"]);
  assert.ok(!fs.existsSync(path.join(output, "evidence.json")));
});
test("F8: rollout scan finds the thread's spawned children and converts their items for analyzeSlot", t => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "flow-rollout-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(scanRollouts({ codexHome: root, parentThread: "P" }), { rollouts: 0, children: [] }, "no sessions dir");
  const dir = path.join(root, "sessions", "2026", "12", "30");
  fs.mkdirSync(dir, { recursive: true });
  const meta = (id, parent, spawn = true) => ({ timestamp: "2026-12-30T06:58:05.000Z", ordinal: 0, type: "session_meta", payload: { id, parent_thread_id: parent ?? null, source: spawn ? { subagent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_path: "/root/acceptance", agent_nickname: "N" } } } : "exec" } });
  const write = (name, lines) => fs.writeFileSync(path.join(dir, name), lines.map(l => JSON.stringify(l) + "\n").join(""));
  write("rollout-a.jsonl", [meta("P", null, false)]);
  assert.deepEqual(scanRollouts({ codexHome: root, parentThread: "P" }), { rollouts: 1, children: [] }, "parent only, no spawn");
  write("rollout-b.jsonl", [meta("C1", "P")]);
  write("rollout-c.jsonl", [meta("C2", "X")]);
  write("rollout-d.jsonl", [meta("C3", null, false)]);
  fs.writeFileSync(path.join(dir, "not-json.jsonl"), "{broken\n");
  const scan = scanRollouts({ codexHome: root, parentThread: "P" });
  fs.writeFileSync(path.join(dir, "rollout-broken.jsonl"), "{broken\n");
  assert.equal(scan.rollouts, 4, "unparsable rollout is skipped, never guessed");
  assert.deepEqual(scan.children.map(c => [c.id, c.agentPath, c.depth]), [["C1", "/root/acceptance", 1]], "only children whose thread_spawn parent is this thread");
  assert.deepEqual(scanRollouts({ codexHome: root, parentThread: null }).children, [], "unknown parent thread yields no children");
  const body = "# skill body\nline 2\nline 3\n";
  const repoDir = path.join(root, "repo");
  for (const [file, content] of [["skills/scd-test/SKILL.md", body], ["skills/scd-quickdev/SKILL.md", "# q\n"], ["skills/scd-quickdev/references/x.md", "partial"]]) { fs.mkdirSync(path.dirname(path.join(repoDir, file)), { recursive: true }); fs.writeFileSync(path.join(repoDir, file), content); }
  git(repoDir, "init", "-q"); git(repoDir, "add", "."); git(repoDir, "-c", "user.name=F", "-c", "user.email=f@x.invalid", "commit", "-qm", "skills");
  const commit = git(repoDir, "rev-parse", "HEAD");
  write("rollout-b.jsonl", [meta("C1", "P"),
    { timestamp: "t", ordinal: 1, type: "event_msg", payload: { type: "item_completed", item: { type: "CommandExecution", id: "e1", command: ["/bin/zsh", "-lc", "cat skills/scd-test/SKILL.md"], aggregated_output: body, exit_code: 0 } } },
    { timestamp: "t", ordinal: 2, type: "event_msg", payload: { type: "item_completed", item: { type: "CommandExecution", id: "e2", command: ["/bin/zsh", "-lc", "cat skills/scd-quickdev/references/x.md"], aggregated_output: "partial", exit_code: 1 } } },
    { timestamp: "t", ordinal: 3, type: "event_msg", payload: { type: "item_completed", item: { type: "AgentMessage", id: "m", content: [{ type: "Text", text: "I read skills/scd-test/SKILL.md" }] } } },
    { timestamp: "t", ordinal: 4, type: "response_item", payload: { type: "custom_tool_call", name: "exec", input: "skills/scd-quickdev/SKILL.md" } },
    { timestamp: "t", ordinal: 5, type: "event_msg", payload: { type: "item_completed", item: { type: "AgentMessage", id: "final", phase: "final_answer", content: [{ type: "Text", text: "验收结论 FAIL：A1 回退。" }] } } }]);
  const events = rolloutToEvents(readText(path.join(dir, "rollout-b.jsonl")));
  assert.deepEqual(events.map(e => [e.type, e.item.type, e.item.exit_code]), [["item.completed", "command_execution", 0], ["item.completed", "command_execution", 1]], "narration and raw response items are not tool actions");
  assert.equal(rolloutFinalAnswer(readText(path.join(dir, "rollout-b.jsonl"))), "验收结论 FAIL：A1 回退。", "only the child's final_answer is the result signal");
  const raw = path.join(root, "raw", "child"); fs.mkdirSync(raw, { recursive: true });
  fs.writeFileSync(path.join(raw, "turn-1.jsonl"), events.map(e => JSON.stringify(e) + "\n").join(""));
  const installed = { id: "thinloop", context: "current-skills", skills: [
    { name: "scd-test", files: [{ file: "SKILL.md", sha256: sha256(body) }] },
    { name: "scd-quickdev", files: [{ file: "SKILL.md", sha256: sha256("# q\n") }, { file: "references/x.md", sha256: sha256("partial") }] }] };
  const report = analyzeSlot({ installed, rawDir: raw, repoDir, sourceCommit: commit });
  assert.equal(report.status, "OBSERVED");
  assert.equal(report.skills["scd-test"].opened, true, "child read the full scd-test body");
  assert.equal(report.skills["scd-quickdev"].referencedOnly, true, "child only referenced quickdev");
  assert.equal(report.skills["scd-quickdev"].files.find(f => f.file === "references/x.md").referenced, true);
});
const readText = file => fs.readFileSync(file, "utf8");

test("F9: under the real Codex workspace-write sandbox .replay/ is writable and .git/ is not", t => {
  if (spawnSync("codex", ["sandbox", "--help"]).status !== 0) { t.diagnostic("codex sandbox unavailable here: writability UNVERIFIED in this environment"); return; }
  const { positive } = fixturePair(t);
  const sandbox = (args, env = process.env) => spawnSync("codex", ["sandbox", "-c", 'sandbox_mode="workspace-write"', "--", ...args], { cwd: positive.repo, env, encoding: "utf8" });
  // Equivalence check for this stand-in: the same sandbox profile must deny .git writes, as the step-0 run did.
  const probe = sandbox([process.execPath, "-e", 'try { require("node:fs").writeFileSync(".git/probe.txt", "x"); console.log("WRITTEN") } catch (e) { console.log("DENIED " + e.code) }']);
  assert.equal(probe.status, 0, probe.stderr);
  if (!/DENIED EPERM|DENIED EACCES/.test(probe.stdout)) { t.diagnostic("codex sandbox CLI does not reproduce workspace-write here: " + probe.stdout.trim() + " — writability UNVERIFIED in this environment"); return; }
  const within = (script) => sandbox([process.execPath, "-e", script]);
  const ok = within('require("node:fs").writeFileSync(".replay/probe.txt", "x"); console.log("written")');
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /written/);
  assert.equal(fs.existsSync(path.join(positive.repo, ".replay", "probe.txt")), true);
  fs.unlinkSync(path.join(positive.repo, ".replay", "probe.txt"));
  const ghRun = sandbox([positive.gh, "pr", "view", "2", "--json", "state"], shimEnv(positive));
  assert.equal(ghRun.status, 0, ghRun.stderr);
  assert.equal(JSON.parse(ghRun.stdout).state, "OPEN", "mock gh runs inside the sandbox and records the call");
  assert.deepEqual(readCalls(positive).map(c => c.verb.join(" ")), ["pr view"]);
});

test("Issue #236 F4: flow freeze ignores gitignored files like skills/.DS_Store while rejecting untracked sources", async t => {
  const source = fs.readFileSync(new URL("../evals/delivery/flow.mjs", import.meta.url), "utf8");
  assert.match(source, /git\(pluginRoot,\s*"ls-files",\s*"--others",\s*"--exclude-standard",\s*"--",\s*\.\.\.sources\)/);

  const { evidenceInventory } = await import("../evals/compact/run.mjs");
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "flow-ignore-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "repo");
  for (const name of ["skills", "evals/discovery", "evals/thinloop", "evals/compact", "evals/delivery", "hooks/validate-state.mjs"]) {
    fs.cpSync(fileURLToPath(new URL("../" + name, import.meta.url)), path.join(cwd, name), { recursive: true });
  }
  fs.writeFileSync(path.join(cwd, ".gitignore"), ".DS_Store\n");
  git(cwd, "init", "--initial-branch=main");
  git(cwd, "add", ".");
  git(cwd, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "freeze");
  const commit = git(cwd, "rev-parse", "HEAD").trim();

  const archive = path.join(root, "archive");
  fs.mkdirSync(archive);
  fs.writeFileSync(path.join(archive, "manifest.json"), JSON.stringify({ commit }));
  const sealPath = path.join(archive, "evidence.json");
  fs.writeFileSync(sealPath, JSON.stringify({ files: evidenceInventory(archive) }));
  const digest = sha256(fs.readFileSync(sealPath, "utf8"));
  const replay = () => spawnSync(process.execPath, ["evals/delivery/flow.mjs", "replay", archive, digest], { cwd, encoding: "utf8" });

  fs.writeFileSync(path.join(cwd, "skills/.DS_Store"), "ignored");
  const ignored = replay();
  assert.equal(ignored.status, 2);
  assert.match(ignored.stderr, /changed manifest/, `gitignored skills/.DS_Store must pass unfrozen source check and reach manifest comparison: ${ignored.stderr}`);

  fs.writeFileSync(path.join(cwd, "skills/foo.md"), "untracked");
  const untracked = replay();
  assert.equal(untracked.status, 2);
  assert.match(untracked.stderr, /unfrozen source/);
});
