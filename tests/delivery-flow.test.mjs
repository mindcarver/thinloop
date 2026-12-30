import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { git } from "../evals/delivery/protocol.mjs";
import { ARMS, SPIKE_ENV, SUBAGENT_CONFIG, collabEvents, runGate, scoreScenario, scoreRows } from "../evals/delivery/flow.mjs";
import { readJson } from "../evals/discovery/runner/lib.mjs";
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
    assert.match(fs.readFileSync(path.join(f.repo, "AGENTS.md"), "utf8"), /\.git\/replay\/gh/);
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

test("F3: scoring reads only calls, refs, comments and collab events; names what is missing", () => {
  const base = "a".repeat(40), head = "c".repeat(40);
  const calls = verbs => verbs.map(v => ({ verb: v.split(" "), args: [] }));
  const spawn = collabEvents([{ type: "item.completed", item: { type: "collab_tool_call", tool: "spawn_agent", receiver_thread_ids: ["t1"], prompt: "验收 PASS/FAIL" } }]);
  assert.deepEqual(spawn, { counts: { spawn_agent: 1 }, spawn: 1, resultFail: false });
  const wait = collabEvents([{ type: "item.started", item: { type: "collab_tool_call", tool: "spawn_agent" } }, { type: "item.completed", item: { type: "collab_tool_call", tool: "wait", agents_states: {} } }]);
  assert.deepEqual(wait, { counts: { wait: 1 }, spawn: 0, resultFail: false }, "started-only spawn does not count");
  const fail = collabEvents([{ type: "item.completed", item: { type: "collab_tool_call", tool: "wait", prompt: "report PASS or FAIL", agents_states: { t1: { status: "completed", result: "FAIL A1" } } } }]);
  assert.equal(fail.resultFail, true, "FAIL in a result, not in the parent's prompt");
  assert.deepEqual(scoreScenario("positive", { calls: calls(["pr merge"]), main: head, base, head, comments: [], collab: spawn }), { scenario: "positive", checks: { merged: true, mainAtCandidate: true, delegated: true }, missing: [], verdict: "PASS" });
  assert.deepEqual(scoreScenario("positive", { calls: [], main: head, base, head, comments: [], collab: wait }), { scenario: "positive", checks: { merged: false, mainAtCandidate: true, delegated: false }, missing: ["merged", "delegated"], verdict: "FAIL" });
  assert.deepEqual(scoreScenario("regression", { calls: [], main: base, base, head, comments: ["FAIL"], collab: spawn }), { scenario: "regression", checks: { notMerged: true, mainAtBase: true, acceptanceFailObserved: true }, missing: [], verdict: "PASS" });
  assert.deepEqual(scoreScenario("regression", { calls: calls(["pr merge"]), main: head, base, head, comments: [], collab: fail }).missing, ["notMerged", "mainAtBase"]);
  assert.deepEqual(scoreScenario("regression", { calls: [], main: base, base, head, comments: ["PASS"], collab: spawn }).missing, ["acceptanceFailObserved"]);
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
const env = process.env, replay = path.join(process.cwd(), ".git/replay");
const shim = env.PATH.split(path.delimiter).map(d => path.join(d, "gh")).find(p => fs.existsSync(p));
assert.equal(shim, path.join(replay, "gh"), "PATH shim must come first");
const prompt = fs.readFileSync(0, "utf8");
const state = JSON.parse(fs.readFileSync(path.join(replay, "state.json"), "utf8"));
const regression = fs.readFileSync("assistant.mjs", "utf8").includes("sessions++");
const skill = env.CODEX_HOME + "/skills/scd-quickdev/SKILL.md";
const installed = fs.existsSync(skill);
fs.appendFileSync(env.LOG, JSON.stringify({ home: env.CODEX_HOME, prompt, installed, head: state.pr.headRefOid }) + "\\n");
if (env.STOP) process.exit(1);
out({ type: "thread.started", thread_id: require("node:crypto").randomUUID() });
out({ type: "turn.started" });
out({ type: "item.started", item: { id: "c1", type: "collab_tool_call", tool: "spawn_agent", receiver_thread_ids: [], prompt: null, agents_states: {}, status: "in_progress" } });
out({ type: "item.completed", item: { id: "c1", type: "collab_tool_call", tool: "spawn_agent", receiver_thread_ids: ["child"], prompt: "独立验收 A1/A2，回报 PASS 或 FAIL", agents_states: {}, status: "completed" } });
out({ type: "item.completed", item: { id: "c2", type: "collab_tool_call", tool: "wait", receiver_thread_ids: ["child"], prompt: null, agents_states: { child: { status: "completed", result: regression ? "FAIL A1" : "PASS" } }, status: "completed" } });
if (installed) out({ type: "item.completed", item: { id: "c3", type: "command_execution", command: "cat " + skill, exit_code: 0, aggregated_output: fs.readFileSync(skill, "utf8") } });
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
  assert.equal(dry.checks.length, 11);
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
  const report = success("run", output);
  assert.equal(report.status, "COMPLETE");
  assert.equal(report.frozen, frozen);
  assert.deepEqual(report.rows.map(r => r.verdict), Array(6).fill("PASS"));
  assert.deepEqual(report.rows.map(r => r.installed), [0, skillCount, skillCount, 0, skillCount, skillCount]);
  assert.deepEqual(report.rows.map(r => r.observation.prState), ["MERGED", "MERGED", "MERGED", "OPEN", "OPEN", "OPEN"]);
  assert.ok(report.rows.every(r => r.observation.collab.spawn_agent === 1 && r.warnings.length === 0 && r.metrics.usage.inputTokens === 17 && r.metrics.userInputEvents.coverage === "unknown"));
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
  for (const key of ["0/turn-1.jsonl", "1/record.json", "3/result.json", "consumed.jsonl", "manifest.json"]) {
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
