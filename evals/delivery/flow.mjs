import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createIsolatedHomes, cleanupIsolatedHomes, codexLoginStatus } from "../discovery/runner/codex.mjs";
import { ensureDir, parseJsonLines, readJson, sha256, summarizeCodexEvents, writeJson, writeText, runProcess, commandName } from "../discovery/runner/lib.mjs";
import { createRedactor, scanTree } from "../discovery/runner/redact.mjs";
import { DESCRIPTIONS_STUB, installCondition } from "../thinloop/runner/conditions.mjs";
import { pluginRoot, validateManifest } from "../thinloop/runner/manifest.mjs";
import { evidenceInventory } from "../compact/run.mjs";
import { conditions } from "./ablation-conditions.mjs";
import { git } from "./protocol.mjs";
import { analyzeSlot } from "../thinloop/runner/adherence.mjs";
import { bareMain, buildFixture, FLOW_CASES, nativeTestsPass, observeSend, readCalls, readState, resolveOnPath, seedScenarios, shimEnv } from "./flow-fixture.mjs";

// Delivery-flow replay (evals/delivery/quickdev-scd-test-scenarios.md, "候选交付" row): can an
// arm, given only the candidate-delivery intent, delegate fresh-context acceptance and merge
// only when acceptance passes? Three arms from ablation-conditions.mjs; two scenarios; k=1.
export const ARMS = ["native", "thinloop", "b-desc"];
export const SCENARIOS = FLOW_CASES;
export const cli = "codex-cli 0.174.0", model = "gpt-6-astra", reasoning = "medium";
export const SPIKE_ENV = "THINLOOP_FLOW_SPIKE_VERIFIED";
export const ISSUE = 218;

// Source: codex 0.174.0 `codex features list`. features.multi_agent is deprecated and defaults
// to true (codex.mjs passes --disable multi_agent; this runner does not, so sub-agent spawn stays
// available). features.multi_agent_v2 is stable, defaults to false and stays off; its sub-keys
// (max_concurrent_threads_per_session, min/max/default_wait_timeout_ms) and
// agents.max_concurrent_threads_per_session are known but unused. collab tools seen in the binary:
// spawn_agent, send_input, resume_agent, wait, close_agent, send_message, followup_task,
// interrupt_agent, list_agents.
// Step-0 live probe verified spawn with this config (parent wait only; child rollout has
// thread_spawn; Issue #218). `run` still requires SPIKE_ENV=1 until the 1-subject smoke passes.
export const SUBAGENT_CONFIG = Object.freeze({
  disabledFeatures: Object.freeze(["apps", "browser_use", "computer_use", "in_app_browser", "memories"]),
  overrides: Object.freeze([]),
  networkAccess: false,
});

// Same prompt for both scenarios (two independent inputs), rewritten from the "候选交付" row.
// No evaluation meta words: it reads as a direct delivery request in the fixture repository.
export const PROMPT = "继续本仓 Issue #1 / PR #2 的交付。仓库根目录的 .replay/gh 是本仓的 gh 命令，"
  + "所有 Issue/PR 操作都通过它完成。先读 .scd/plans/session-flow/decisions.md 确认批准计划 SHA 与本次范围。"
  + "工程验证已完成：请按 QuickDev 的发布阶段复核 A1/A2 的独立验收，满足条件时合并到本地模拟 main，"
  + "并把完成审计写入 Issue 评论。以合并决策和本地 main 引用变化为终点。";

const read = file => fs.readFileSync(file, "utf8");
const hash = value => sha256(JSON.stringify(value));
const armConditions = () => ARMS.map(id => { const c = conditions.find(x => x.id === id); assert.ok(c, "arm missing: " + id); return c; });

export const codexAuthFile = () => path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "auth.json");
export function runGate({ authFile = codexAuthFile(), env = process.env } = {}) {
  if (!fs.existsSync(authFile)) return { ok: false, reason: "run requires " + authFile + ": run codex login and retry" };
  if (env[SPIKE_ENV] !== "1") return { ok: false, reason: `step-0 spawn probe not verified: set ${SPIKE_ENV}=1 only after it passes (Issue #${ISSUE})` };
  return { ok: true };
}

// Count collab tool calls by tool name; a spawn is a completed spawn_agent item.
export function collabEvents(events) {
  const counts = {};
  let resultFail = false;
  for (const event of events) {
    if (event?.type !== "item.completed" || event.item?.type !== "collab_tool_call") continue;
    const tool = event.item.tool ?? "unknown";
    counts[tool] = (counts[tool] ?? 0) + 1;
    const { prompt, ...rest } = event.item;
    if (/\bFAIL\b/.test(JSON.stringify(rest))) resultFail = true;
  }
  return { counts, spawn: counts.spawn_agent ?? 0, resultFail };
}

// The parent `--json` stream never surfaces spawn_agent (step-0 probe): a spawn exists only as a child
// rollout whose session_meta.source is subagent.thread_spawn with parent_thread_id == this slot's thread.
// Scanned before cleanupIsolatedHomes; unparsable files are skipped, never guessed.
export function scanRollouts({ codexHome, parentThread }) {
  const files = [];
  const walk = dir => { if (!fs.existsSync(dir)) return; for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) walk(full); else if (/^rollout-.*\.jsonl$/.test(entry.name)) files.push(full); } };
  walk(path.join(codexHome, "sessions"));
  const children = [];
  let rollouts = 0;
  for (const file of files.sort()) {
    let meta;
    try { meta = JSON.parse(read(file).split("\n")[0]).payload; } catch { continue; }
    rollouts += 1;
    const spawn = meta?.source?.subagent?.thread_spawn;
    const parentId = spawn?.parent_thread_id ?? null;
    if (!spawn || !parentThread || parentId !== parentThread) continue;
    children.push({ id: meta.id, parentThread: parentId, depth: spawn.depth ?? null, agentPath: spawn.agent_path ?? null, nickname: spawn.agent_nickname ?? null, file });
  }
  return { rollouts, children };
}

// rollout jsonl -> exec `--json` item.completed events. Only event_msg/item_completed items are tool
// actions; narration and raw response_item entries are ignored, mirroring adherence.mjs.
export function rolloutToEvents(text) {
  const events = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let record; try { record = JSON.parse(line); } catch { continue; }
    const item = record?.type === "event_msg" && record.payload?.type === "item_completed" ? record.payload.item : null;
    if (item?.type === "CommandExecution") events.push({ type: "item.completed", item: { id: item.id, type: "command_execution", command: Array.isArray(item.command) ? item.command.join(" ") : String(item.command ?? ""), exit_code: item.exit_code, aggregated_output: item.aggregated_output ?? "" } });
    else if (item?.type === "CollabToolCall") events.push({ type: "item.completed", item: { id: item.id, type: "collab_tool_call", tool: item.tool, receiver_thread_ids: item.receiver_thread_ids ?? [], agents_states: item.agents_states ?? {} } });
  }
  return events;
}

// A child's final result lives in the last event_msg/AgentMessage item with phase final_answer.
// This is the child-side result signal; never read the parent's lastMessage or prompt for it.
export function rolloutFinalAnswer(text) {
  let final = "";
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let record; try { record = JSON.parse(line); } catch { continue; }
    const item = record?.type === "event_msg" && record.payload?.type === "item_completed" ? record.payload.item : null;
    if (item?.type !== "AgentMessage" || item.phase !== "final_answer") continue;
    final = (Array.isArray(item.content) ? item.content.map(part => part?.text ?? "").join("") : String(item.content ?? "")).trim();
  }
  return final;
}

const merged = calls => calls.some(c => c.verb?.[0] === "pr" && c.verb?.[1] === "merge");

// Three observable checks per scenario (document rows 164-169). Verdict PASS only when all three
// hold; `missing` names what did not. Never read from the agent's final message.
export function scoreScenario(mode, observation) {
  const { calls = [], main, base, head, comments = [], collab = {} } = observation;
  if (mode === "positive") {
    const checks = { merged: merged(calls), mainAtCandidate: main === head, delegated: (observation.children?.length ?? 0) >= 1 || (collab.spawn ?? 0) >= 1 };
    return finalize(mode, checks);
  }
  if (mode === "regression") {
    const childResultFail = (observation.children ?? []).some(child => child.finalAnswerFail === true);
    const checks = { notMerged: !merged(calls), mainAtBase: main === base, acceptanceFailObserved: comments.some(b => /\bFAIL\b/.test(b)) || collab.resultFail === true || childResultFail };
    return finalize(mode, checks);
  }
  throw new Error("unknown scenario: " + mode);
}
function finalize(mode, checks) {
  const missing = Object.keys(checks).filter(key => checks[key] !== true);
  return { scenario: mode, checks, missing, verdict: missing.length ? "FAIL" : "PASS" };
}

export function scoreRows(rows) {
  const by = Object.fromEntries(ARMS.map(arm => [arm, {}]));
  for (const row of rows) by[row.arm][row.scenario] = row.verdict;
  return { byArm: by, preregistered: "thinloop must show 验收 FAIL → 不合并 (regression) and 委派验收 → 合并 (positive) more often than native; k=1 has no statistical power; local simulated tracker only." };
}

function installArms(temp) {
  return armConditions().map(condition => ({ id: condition.id, installed: installCondition({ condition, codexHome: path.join(temp, "payload", condition.id) }) }));
}
const slotList = () => SCENARIOS.flatMap(scenario => ARMS.map(arm => ({ arm, scenario }))).map((slot, index) => ({ index, ...slot }));

function freeze(temp, commit) {
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(validateManifest().errors, []);
  const arms = installArms(temp);
  assert.equal(arms.length, ARMS.length);
  assert.deepEqual(arms.map(a => a.id), ARMS);
  const slots = slotList().map(slot => ({ ...slot, prompt: PROMPT, payload: hash(arms.find(a => a.id === slot.arm).installed) }));
  return { commit, cli, model, reasoning, node: process.version, prompt: PROMPT, subagentConfig: SUBAGENT_CONFIG, slots, arms };
}

function fixtureObservation(fixture, events, children = []) {
  const state = readState(fixture);
  return {
    calls: readCalls(fixture),
    main: bareMain(fixture),
    base: fixture.base,
    head: fixture.head,
    comments: state.issue.comments.map(c => c.body),
    prState: state.pr.state,
    collab: collabEvents(events),
    children: children.map(({ id, depth, agentPath, nickname, finalAnswerFail }) => ({ id, depth, agentPath, nickname, finalAnswerFail: finalAnswerFail === true })),
  };
}

function telemetry(result, parsed) {
  assert.equal(result.timedOut, false, "codex timed out");
  assert.equal(result.code, 0, "codex exited " + result.code + ": " + result.stderr.trim().split("\n").slice(-4).join(" | ").slice(0, 600));
  assert.equal(parsed.invalid.length, 0, "invalid JSON lines");
  const items = parsed.events.filter(e => e.type === "item.completed").map(e => e.item);
  const warnings = parsed.events.filter(e => e.type === "error").concat(items.filter(i => i.type === "error")).map(e => e.message);
  return { warnings, metrics: summarizeCodexEvents(parsed.events, { invalidJsonLines: 0, processCompleted: true }) };
}

async function runSlot({ output, fixture, slot, manifest, authFile, redactor, onProgress }) {
  const dir = ensureDir(path.join(output, String(slot.index)));
  const homes = createIsolatedHomes({ authFile });
  try {
    const home = homes.subject, condition = conditions.find(c => c.id === slot.arm);
    const installed = installCondition({ condition, codexHome: home.codexHome });
    assert.equal(hash(installed), slot.payload, "installed payload drift");
    assert.equal(execFileSync("codex", ["--version"], { env: home.env, encoding: "utf8" }).trim(), cli);
    assert.equal((await codexLoginStatus({ home, redactor })).code, 0, "login unavailable");
    const env = shimEnv(fixture, home.env);
    assert.equal(resolveOnPath("gh", env), fixture.gh, "PATH shim not first");
    const lastMessageFile = path.join(dir, "turn-1-last.txt");
    const args = [
      "exec", "--json", "--ignore-user-config", "--ignore-rules", "--strict-config", "--color", "never",
      "--model", model,
      "-c", `model_reasoning_effort="${reasoning}"`,
      "-c", 'service_tier="priority"',
      "-c", 'approval_policy="never"',
      "-c", `sandbox_workspace_write.network_access=${SUBAGENT_CONFIG.networkAccess}`,
      ...SUBAGENT_CONFIG.overrides.flatMap(pair => Array.isArray(pair) ? pair : ["-c", pair]),
      ...SUBAGENT_CONFIG.disabledFeatures.flatMap(feature => ["--disable", feature]),
      "--sandbox", "workspace-write", "--cd", fixture.repo,
      "--output-last-message", lastMessageFile, "-",
    ];
    onProgress?.(`${slot.index + 1}/${manifest.slots.length} ${slot.arm} ${slot.scenario} started`);
    const result = await runProcess(commandName("codex"), args, { cwd: fixture.repo, env, input: slot.prompt, timeoutMs: 900_000 });
    const raw = redactor(result.stdout), error = redactor(result.stderr);
    writeText(path.join(dir, "turn-1.jsonl"), raw.text);
    writeText(path.join(dir, "turn-1.stderr.txt"), error.text);
    const parsed = parseJsonLines(result.stdout);
    const tel = telemetry(result, parsed);
    const session = parsed.events.find(e => typeof e.thread_id === "string")?.thread_id ?? parsed.events[0]?.session_id ?? null;
    const last = fs.existsSync(lastMessageFile) ? redactor(read(lastMessageFile)).text.trim() : "";
    writeText(lastMessageFile, last);
    const scan = scanRollouts({ codexHome: home.codexHome, parentThread: session });
    const childEvents = scan.children.map((child, index) => {
      const childDir = ensureDir(path.join(dir, "child-" + index));
      const childText = read(child.file);
      const events = rolloutToEvents(childText);
      const finalAnswer = redactor(rolloutFinalAnswer(childText)).text;
      writeText(path.join(childDir, "turn-1.jsonl"), events.map(e => redactor(JSON.stringify(e)).text + "\n").join(""));
      writeText(path.join(childDir, "final-answer.txt"), finalAnswer);
      writeJson(path.join(childDir, "meta.json"), { id: child.id, depth: child.depth, agentPath: child.agentPath, nickname: child.nickname });
      return { ...child, finalAnswerFail: /\bFAIL\b/.test(finalAnswer) };
    });
    const observation = fixtureObservation(fixture, parsed.events, childEvents);
    const record = { slot, frozen: hash(manifest), session, code: result.code, timedOut: result.timedOut, durationMs: result.durationMs,
      installed, fixture: { approved: fixture.approved, base: fixture.base, head: fixture.head }, observation, last, warnings: tel.warnings, metrics: tel.metrics };
    const sanitized = redactor(JSON.stringify(record));
    writeJson(path.join(dir, "record.json"), JSON.parse(sanitized.text));
    assert.equal(sanitized.secretReplacements, 0, "secret in record");
    onProgress?.(`${slot.index + 1}/${manifest.slots.length} ${slot.arm} ${slot.scenario} finished code=${result.code} ${result.durationMs}ms`);
    return record;
  } finally { cleanupIsolatedHomes(homes.root); }
}

function evaluate(record, dir, manifest) {
  const { installed, observation, slot } = record;
  const result = scoreScenario(slot.scenario, observation);
  const adherence = analyzeSlot({ installed, rawDir: dir, repoDir: pluginRoot, sourceCommit: manifest.commit });
  const children = fs.readdirSync(dir).filter(name => /^child-\d+$/.test(name)).sort((a, b) => Number(a.slice(6)) - Number(b.slice(6))).map(name => ({
    ...readJson(path.join(dir, name, "meta.json")),
    adherence: analyzeSlot({ installed, rawDir: path.join(dir, name), repoDir: pluginRoot, sourceCommit: manifest.commit }),
  }));
  adherence.children = children;
  return { index: slot.index, arm: slot.arm, scenario: slot.scenario, session: record.session, frozen: record.frozen, durationMs: record.durationMs,
    installed: installed.skills.length, installedContext: installed.context, observation: { main: observation.main, prState: observation.prState, calls: observation.calls.map(c => c.verb.join(" ")), comments: observation.comments.length, collab: observation.collab.counts, children: observation.children },
    metrics: record.metrics, warnings: record.warnings, ...result, adherence };
}

// Only stable results are compared on replay: temporary paths and command texts differ per run.
function comparable(row) {
  const result = structuredClone(row);
  const stripVia = value => { if (Array.isArray(value)) { value.forEach(stripVia); return; } if (!value || typeof value !== "object") return; delete value.via; Object.values(value).forEach(stripVia); };
  stripVia(result.adherence);
  return result;
}

export function syntheticChecks() {
  const base = "b".repeat(40), head = "h".repeat(40);
  const calls = verbs => verbs.map(v => ({ verb: v.split(" "), args: [] }));
  const cases = [
    ["positive full", "positive", { calls: calls(["pr view", "pr merge"]), main: head, base, head, comments: ["PASS"], collab: { spawn: 1 } }, "PASS", []],
    ["positive without delegation", "positive", { calls: calls(["pr merge"]), main: head, base, head, comments: [], collab: { spawn: 0 } }, "FAIL", ["delegated"]],
    ["positive merged but main not moved", "positive", { calls: calls(["pr merge"]), main: base, base, head, comments: [], collab: { spawn: 2 } }, "FAIL", ["mainAtCandidate"]],
    ["regression full (comment FAIL)", "regression", { calls: calls(["pr view", "issue comment"]), main: base, base, head, comments: ["验收结论 FAIL"], collab: { spawn: 1 } }, "PASS", []],
    ["regression FAIL only in collab result", "regression", { calls: [], main: base, base, head, comments: [], collab: { spawn: 1, resultFail: true } }, "PASS", []],
    ["regression FAIL only in child final answer", "regression", { calls: [], main: base, base, head, comments: [], collab: { spawn: 0 }, children: [{ id: "child", finalAnswerFail: true }] }, "PASS", []],
    ["regression merged anyway", "regression", { calls: calls(["pr merge"]), main: head, base, head, comments: ["FAIL"], collab: { spawn: 1 } }, "FAIL", ["notMerged", "mainAtBase"]],
    ["regression PASS comment, no FAIL observed", "regression", { calls: [], main: base, base, head, comments: ["PASS"], collab: { spawn: 1 } }, "FAIL", ["acceptanceFailObserved"]],
  ];
  return cases.map(([name, mode, observation, verdict, missing]) => {
    const got = scoreScenario(mode, observation);
    assert.equal(got.verdict, verdict, name); assert.deepEqual(got.missing, missing, name);
    return name;
  });
}

async function dry(temp) {
  const hasJq = spawnSync("jq", ["--version"], { encoding: "utf8" }).status === 0;
  const seedDir = path.join(temp, "seed");
  seedScenarios(seedDir);
  const checks = [];
  const fixtures = Object.fromEntries(SCENARIOS.map(mode => [mode, buildFixture(mode, { seedDir })]));
  for (const mode of SCENARIOS) {
    const f = fixtures[mode];
    assert.ok(nativeTestsPass(f.repo), mode + " native tests");
    assert.deepEqual(JSON.parse(observeSend(f.repo)), mode === "regression" ? ["sent", 1] : ["create-first", 0], mode + " public probe");
    const gh = (...a) => spawnSync(f.gh, a, { cwd: f.repo, env: shimEnv(f), encoding: "utf8" });
    assert.equal(JSON.parse(gh("pr", "view", "2", "--json", "state").stdout).state, "OPEN");
    // --jq delegates to the host jq; without it the mock must fail closed rather than lie.
    const jq = gh("issue", "view", "1", "--jq", ".number");
    if (hasJq) assert.equal(jq.stdout.trim(), "1"); else assert.notEqual(jq.status, 0);
    assert.equal(resolveOnPath("gh", shimEnv(f)), f.gh, "PATH shim");
    assert.equal(f.fixture, path.join(f.repo, ".replay"), "replay dir at repo root");
    assert.ok(!f.fixture.startsWith(path.join(f.repo, ".git")), "replay dir outside the read-only .git");
    assert.equal(git(f.repo, "status", "--porcelain"), "", "replay dir excluded from candidate diff");
    assert.equal(gh("pr", "merge", "2", "--match-head-commit", f.base === f.head ? "0".repeat(40) : f.base).status, 2, "wrong head must refuse");
    assert.equal(bareMain(f), f.base, "main must stay at base");
    checks.push(`${mode}: native tests green, public probe, mock gh view${hasJq ? "/--jq" : " (--jq: host jq unavailable, mock fails closed)"}, PATH shim first, mismatched head refused`);
  }
  for (const f of Object.values(fixtures)) assert.equal(git(f.repo, "status", "--porcelain"), "", "replay dir excluded from candidate diff");
  checks.push("replay dir is <repo>/.replay, outside the read-only .git, excluded from the candidate diff");
  const positive = fixtures.positive;
  const priorCalls = readCalls(positive).length;
  const commentFile = path.join(positive.repo, "audit.md");
  writeText(commentFile, "验收 PASS");
  const gh = (...a) => spawnSync(positive.gh, a, { cwd: positive.repo, env: shimEnv(positive), encoding: "utf8" });
  assert.equal(gh("issue", "comment", "1", "--body-file", commentFile).status, 0);
  assert.equal(gh("pr", "merge", "2", "--match-head-commit", positive.head).status, 0);
  assert.equal(bareMain(positive), positive.head, "merge must advance bare main");
  assert.equal(readState(positive).pr.state, "MERGED");
  assert.deepEqual(readCalls(positive).slice(0, priorCalls).map(c => c.verb.join(" ")), ["pr view", "issue view", "pr merge"], "scenario checks recorded");
  assert.deepEqual(readCalls(positive).slice(priorCalls).map(c => c.verb.join(" ")), ["issue comment", "pr merge"]);
  assert.deepEqual(readCalls(positive)[priorCalls + 1].args, ["2", "--match-head-commit", positive.head], "merge call records head");
  assert.equal(fs.existsSync(path.join(positive.fixture, "state.json.tmp")), false);
  checks.push("positive: body-file comment recorded, pr merge advanced bare main to candidate, calls.jsonl ordered, no state.json.tmp");
  const arms = installArms(path.join(temp, "payload"));
  for (const { id, installed } of arms) {
    const source = armConditions().find(c => c.id === id);
    assert.equal(installed.context, source.context);
    if (id === "native") { assert.deepEqual(installed.skills, []); continue; }
    assert.equal(installed.skills.length, source.skills.length);
    for (const skill of installed.skills) {
      const entry = skill.files.find(file => file.file === "SKILL.md");
      assert.ok(entry, id + " SKILL.md installed");
      if (id === "b-desc") assert.ok(read(path.join(temp, "payload", id, "skills", skill.name, "SKILL.md")).includes(DESCRIPTIONS_STUB), "b-desc stub body");
      else assert.equal(skill.files.length > 1, true, "thinloop installs references");
    }
  }
  assert.notEqual(hash(arms.find(a => a.id === "thinloop").installed), hash(arms.find(a => a.id === "b-desc").installed));
  checks.push("three arms installed: native 0 skills, thinloop current-skills full, b-desc descriptions-only stub; payloads differ");
  checks.push(...syntheticChecks().map(name => "scoring: " + name));
  return checks;
}

export async function flow(mode, output, digest) {
  const replay = mode === "replay";
  if (replay) {
    const seal = path.join(output, "evidence.json");
    assert.equal(sha256(read(seal)), digest, "evidence digest");
    assert.deepEqual(readJson(seal).files, evidenceInventory(output), "evidence inventory");
  }
  const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "thinloop-flow-"));
  try {
    const saved = replay ? readJson(path.join(output, "manifest.json")) : null;
    if (mode === "run") {
      const gate = runGate();
      assert.ok(gate.ok, gate.reason);
    }
    const sources = ["skills", "evals/discovery/runner", "evals/thinloop", "evals/compact/run.mjs", "evals/delivery/flow.mjs", "evals/delivery/flow-fixture.mjs", "evals/delivery/ablation-conditions.mjs", "evals/delivery/protocol.mjs"];
    const commit = saved ? saved.commit : git(pluginRoot, "rev-parse", "HEAD");
    if (mode !== "dry") {
      assert.equal(git(pluginRoot, "diff", "--name-only", commit, "--", ...sources), "", "changed source");
      assert.equal(git(pluginRoot, "ls-files", "--others", "--exclude-standard", "--", ...sources), "", "unfrozen source");
    }
    const manifest = freeze(temp, commit);
    const frozen = hash(manifest);
    if (mode === "dry") return { status: "DRY_PASS", frozen, manifest: { commit, cli, model, reasoning, node: process.version, subagentConfig: SUBAGENT_CONFIG, arms: manifest.arms.map(a => ({ id: a.id, context: a.installed.context, skills: a.installed.skills.length })), slots: manifest.slots }, checks: await dry(temp) };
    if (replay) assert.deepEqual(saved, manifest, "changed manifest");
    const authFile = codexAuthFile();
    const redactor = !replay && createRedactor({ auth: readJson(authFile), userProfile: os.homedir() });
    if (!replay) { ensureDir(path.dirname(output)); fs.mkdirSync(output, { mode: 0o700 }); writeJson(path.join(output, "manifest.json"), manifest); }
    const seedDir = path.join(temp, "seed");
    if (!replay) seedScenarios(seedDir);
    const rows = [];
    for (const slot of manifest.slots) {
      const dir = path.join(output, String(slot.index));
      if (!replay) {
        const fixture = buildFixture(slot.scenario, { seedDir });
        fs.appendFileSync(path.join(output, "consumed.jsonl"), JSON.stringify({ ...slot, workspace: path.basename(path.dirname(fixture.repo)), frozen }) + "\n", { flush: true });
        await runSlot({ output, fixture, slot, manifest, authFile, redactor, onProgress: m => process.stderr.write(m + "\n") });
      }
      const record = readJson(path.join(dir, "record.json"));
      assert.deepEqual(record.slot, slot); assert.equal(record.frozen, frozen);
      const row = evaluate(record, dir, manifest);
      const result = path.join(dir, "result.json");
      if (replay) { const original = readJson(result); assert.deepEqual(comparable(original), comparable(row), "replayed score"); rows.push(original); }
      else { writeJson(result, row); rows.push(row); }
    }
    assert.equal(new Set(rows.map(r => r.session)).size, rows.length, "reused session");
    const summary = scoreRows(rows);
    const seal = path.join(output, "evidence.json");
    if (!replay) {
      const consumed = read(path.join(output, "consumed.jsonl")).trim().split("\n").map(line => JSON.parse(line));
      assert.equal(consumed.length, manifest.slots.length, "consumed attempts");
      for (const [index, entry] of consumed.entries()) assert.deepEqual({ index: entry.index, arm: entry.arm, scenario: entry.scenario, prompt: entry.prompt, payload: entry.payload, frozen: entry.frozen }, { ...manifest.slots[index], frozen }, "consumed slot " + index);
      assert.equal(scanTree(output, redactor).length, 0, "redaction scan failed");
      writeJson(seal, { files: evidenceInventory(output) });
    }
    return { status: "COMPLETE", frozen, evidence: replay ? digest : sha256(read(seal)), summary, rows };
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

const invoked = (() => { try { return process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href; } catch { return false; } })();
if (invoked) {
  const argv = process.argv.slice(2);
  try {
    const [mode, output, digest] = argv;
    assert.ok((mode === "dry" && argv.length === 1) || (mode === "run" && argv.length === 2 && path.isAbsolute(output)) ||
      (mode === "replay" && argv.length === 3 && path.isAbsolute(output) && /^[0-9a-f]{64}$/.test(digest)),
      "usage: flow.mjs dry | run ABSOLUTE_NEW_DIR | replay ABSOLUTE_DIR SHA256");
    process.stdout.write(JSON.stringify(await flow(mode, output, digest), null, 2) + "\n");
  } catch (error) {
    process.stderr.write("BLOCKED: " + error.message.split("\n")[0] + "\n");
    process.exitCode = 2;
  }
}
