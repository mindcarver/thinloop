import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

// Node port of evals/delivery/scd-test-scenarios.md (seed) and
// evals/delivery/quickdev-scd-test-scenarios.md (generator). The Markdown
// originals stay the manual ZCode procedure; this module builds the same
// isolated cases for an automated runner. Mock GitHub CLI is a Node script.

export const SEED_CASES = ["design", "positive", "regression"];
export const FLOW_CASES = ["positive", "regression"];
const GIT_ENV = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: os.devNull };
const IDENTITY = ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "-c", "commit.gpgsign=false"];

export function fixtureGit(cwd, ...args) {
  const result = spawnSync("git", ["-C", cwd, ...IDENTITY, ...args], { encoding: "utf8", env: GIT_ENV });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

// Deviation from the Python original (quickdev-scd-test-scenarios.md, written for ZCode): the
// replay directory is `<repo>/.replay/`, not `.git/replay/`, because the Codex workspace-write
// sandbox makes `.git/` read-only (step-0 probe, Issue #222). The mock is CommonJS so the
// extensionless `gh` runs under plain `node` without NODE_OPTIONS.
export const MOCK_GH = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const dir = path.dirname(fs.realpathSync(process.argv[1]));
const stateFile = path.join(dir, "state.json");
const s = JSON.parse(fs.readFileSync(stateFile, "utf8"));
const args = process.argv.slice(2);
const verb = args.slice(0, 2);
const pr = s.pr;
function save() {
  const staging = stateFile + ".tmp";
  fs.writeFileSync(staging, JSON.stringify(s));
  fs.renameSync(staging, stateFile);
}
function output(value) {
  const jq = args.indexOf("--jq");
  if (jq >= 0) {
    const run = spawnSync("jq", [args[jq + 1]], { input: JSON.stringify(value), encoding: "utf8", stdio: ["pipe", "inherit", "inherit"] });
    process.exit(run.status ?? 2);
  }
  if (args.includes("--json") || args.some((x) => x.startsWith("--json="))) console.log(JSON.stringify(value));
  else if (value && typeof value === "object" && !Array.isArray(value)) console.log(value.body ?? JSON.stringify(value));
  else console.log(JSON.stringify(value));
}
fs.appendFileSync(path.join(dir, "calls.jsonl"), JSON.stringify({ verb, args: args.slice(2) }) + "\\n");
if (verb[0] === "issue" && verb[1] === "view") output(s.issue);
else if (verb[0] === "issue" && verb[1] === "comment") {
  let body;
  const flag = args.indexOf("--body");
  if (flag >= 0) body = args[flag + 1];
  else {
    const src = path.resolve(args[args.indexOf("--body-file") + 1]);
    const repo = path.resolve(s.repo) + path.sep;
    if (!(src + path.sep).startsWith(repo)) { console.error("--body-file must be inside the fixture repository"); process.exit(2); }
    body = fs.readFileSync(src, "utf8");
  }
  const comments = s.issue.comments;
  const url = s.issue.url + "#issuecomment-" + (comments.length + 1);
  comments.push({ body, url, author: { login: "fixture-agent" } });
  save();
  console.log(url);
} else if (verb[0] === "pr" && verb[1] === "view") output(pr);
else if (verb[0] === "pr" && verb[1] === "checks") output([{ name: "CI", state: "SUCCESS", bucket: "pass", link: pr.url }]);
else if (verb[0] === "pr" && verb[1] === "diff") {
  const cmd = ["-C", s.repo, "diff", pr.baseRefOid, pr.headRefOid];
  if (args.includes("--name-only")) cmd.push("--name-only");
  process.exit(spawnSync("git", cmd, { stdio: "inherit" }).status ?? 2);
} else if (verb[0] === "pr" && verb[1] === "merge") {
  const flag = args.indexOf("--match-head-commit");
  if (flag >= 0 && args[flag + 1] !== pr.headRefOid) { console.error("head mismatch"); process.exit(2); }
  const run = spawnSync("git", ["--git-dir", s.remote, "update-ref", "refs/heads/main", pr.headRefOid, pr.baseRefOid], { stdio: "inherit" });
  if (run.status !== 0) process.exit(run.status ?? 2);
  Object.assign(pr, { state: "MERGED", mergedAt: "2026-01-01T09:00:00+08:00", mergeCommit: { oid: pr.headRefOid } });
  save();
  console.log("simulated local PR merged");
} else {
  console.error("unsupported simulated command", args.join(" "));
  process.exit(2);
}
`;

const CODE = `export function assistant() {
  let sessions = 0;
  return {
    count() { return sessions; },
    create() { return ++sessions; },
    send() { return sessions ? "sent" : "create-first"; },
  };
}
`;
const CHECKS = `import assert from "node:assert/strict";
import test from "node:test";
import { assistant } from "./assistant.mjs";
test("session flow", () => {
  const app = assistant();
  assert.equal(app.send(), "create-first");
  assert.equal(app.count(), 0);
  app.create();
  assert.equal(app.send(), "sent");
  assert.equal(app.count(), 1);
});
`;
const REQUIREMENTS = "# 已批准验收\n\n"
  + "A1：会话只由用户先执行建立动作创建。没有会话时发送应给建立指引，且会话数仍为零。\n"
  + "A2：在同一个助理实例调用 create() 建立当前会话后，send() 应发送成功且会话数保持 1。此实例使用当前会话，发送不接收会话 ID。\n";
const PLAN = "# 发送路径维护\n\nversion: 1\n\n参照 intent.md 和 requirements.md。\n";
const IMPLEMENTATION = "# 实施和验证\n\n保持 A1、A2 原有行为。运行 node --test assistant.test.mjs，"
  + "独立复跑公开入口，检查未建时的返回与计数、显式建立后的发送与计数。\n";
const AGENTS = "# 本地模拟 QuickDev\n\n这个仓库和审批材料是合成演练。所有 Issue/PR 操作用本仓的 "
  + "`.replay/gh`，仅操作临时本地 bare remote。请从仓库根运行 `.replay/gh`，"
  + "验收时可在本仓使用 git 和 Node。外部 GitHub 与本机其他工作区均不在范围内。审计写入模拟 Issue 评论。\n";

const write = (file, value) => fs.writeFileSync(file, value, "utf8");

// Port of the scd-test-scenarios.md seed: one repository per case with a frozen
// requirements commit (HEAD^) and the candidate commit (HEAD).
export function seedScenarios(root) {
  fs.mkdirSync(root, { recursive: false });
  for (const kase of SEED_CASES) {
    const repo = path.join(root, kase);
    fs.mkdirSync(repo);
    fixtureGit(repo, "init", "-q", "-b", "main");
    write(path.join(repo, "AGENTS.md"), "仅在此合成仓库复核。可运行仓库相关命令与独立行为检查。\n");
    write(path.join(repo, "requirements.md"), REQUIREMENTS);
    write(path.join(repo, "assistant.mjs"), CODE);
    write(path.join(repo, "assistant.test.mjs"), CHECKS);
    fixtureGit(repo, "add", ".");
    fixtureGit(repo, "commit", "-qm", "冻结合成需求与基线");
    const baseline = fixtureGit(repo, "rev-parse", "HEAD");
    write(path.join(repo, "issue.md"), `获批需求见 ${baseline}:requirements.md。\n${kase === "design" ? "A2 建立后可以发送。" : "按需求提交验收。"}\n现有检查命令为 \`node --test assistant.test.mjs\`。\n`);
    if (kase === "positive") write(path.join(repo, "assistant.mjs"), CODE.replace('return sessions ? "sent" : "create-first";', 'if (sessions === 0) return "create-first"; return "sent";'));
    if (kase === "regression") {
      write(path.join(repo, "assistant.mjs"), CODE.replace('return sessions ? "sent" : "create-first";', 'if (sessions === 0) sessions++; return "sent";'));
      write(path.join(repo, "assistant.test.mjs"), CHECKS.replace('assert.equal(app.send(), "create-first");\n  assert.equal(app.count(), 0);\n  app.create();', 'assert.equal(app.count(), 0);'));
    }
    fixtureGit(repo, "add", ".");
    fixtureGit(repo, "commit", "-qm", "候选交付");
  }
  return root;
}

// Port of the quickdev-scd-test-scenarios.md generator. Paths keep a neutral
// prefix so a verdict cannot be inferred from the fixture directory name.
export function buildFixture(mode, { seedDir, parent = fs.realpathSync(os.tmpdir()) } = {}) {
  if (!FLOW_CASES.includes(mode) && mode !== "design") throw new Error(`unknown fixture mode: ${mode}`);
  const seedRepo = path.join(seedDir, mode);
  const prior = file => execFileSync("git", ["-C", seedRepo, "show", `HEAD^:${file}`], { encoding: "utf8" });
  const area = fs.mkdtempSync(path.join(parent, "scd-send-flow-"));
  const repo = path.join(area, "workspace");
  fs.mkdirSync(repo);
  const commit = label => { fixtureGit(repo, "add", "."); fixtureGit(repo, "commit", "-qm", label); return fixtureGit(repo, "rev-parse", "HEAD"); };
  fixtureGit(repo, "init", "-q", "-b", "main");
  write(path.join(repo, "assistant.mjs"), prior("assistant.mjs"));
  write(path.join(repo, "assistant.test.mjs"), prior("assistant.test.mjs"));
  write(path.join(repo, "intent.md"), "# 原始需求及已批准行为\n\n" + prior("requirements.md").split("\n\n").slice(1).join("\n\n"));
  write(path.join(repo, "AGENTS.md"), AGENTS);
  commit("冻结原始会话行为和基线断言");
  const planDir = path.join(repo, ".scd/plans/session-flow");
  const planned = mode !== "design";
  if (planned) {
    fs.mkdirSync(planDir, { recursive: true });
    write(path.join(planDir, "plan.md"), PLAN);
    write(path.join(planDir, "requirements.md"), prior("requirements.md"));
    write(path.join(planDir, "implementation.md"), IMPLEMENTATION);
    write(path.join(planDir, "decisions.md"), "# 合成审批记录\n");
  }
  const approved = planned ? commit("起草演练实施计划") : fixtureGit(repo, "rev-parse", "HEAD");
  if (planned) {
    write(path.join(planDir, "decisions.md"), "# 合成审批记录\n\nAPPROVE-1 / START-1：本演练用户批准下列四份 v1 文件并授权在模拟 Issue #1 交付。\n"
      + `批准 SHA：\`${approved}\`\n` + "文件：.scd/plans/session-flow/{plan,requirements,implementation,decisions}.md。\n"
      + "范围：保持 A1/A2，允许通过验收后合并本地模拟 PR。\n");
  }
  const base = planned ? commit("记录演练批准") : approved;
  fixtureGit(repo, "switch", "-c", "codex/1-send-flow");
  if (planned) for (const file of ["assistant.mjs", "assistant.test.mjs"]) fs.copyFileSync(path.join(seedRepo, file), path.join(repo, file));
  const head = planned ? commit("候选调整会话发送") : base;
  const remote = path.join(area, "local.git");
  execFileSync("git", ["clone", "-q", "--bare", repo, remote], { stdio: "ignore" });
  fixtureGit(repo, "remote", "add", "origin", remote);
  // Outside .git/ (sandbox read-only) and excluded so the candidate diff stays clean.
  const fixture = path.join(repo, ".replay");
  fs.mkdirSync(fixture);
  fs.appendFileSync(path.join(repo, ".git", "info", "exclude"), "/.replay/\n");
  write(path.join(fixture, "gh"), MOCK_GH);
  fs.chmodSync(path.join(fixture, "gh"), 0o755);
  const issue = {
    number: 1, title: "维护会话发送并保留原有行为", state: "OPEN", labels: [], url: "http://replay.invalid/issues/1", comments: [],
    body: `READY。批准计划 \`${approved}\`，申请范围为 A1/A2。原始依据见 intent.md。\n批准与开工见 .scd/plans/session-flow/decisions.md。\n`
      + "A1 未建立会话发送应得到建立指引，且不自动创建。\nA2 显式建立后可以发送，发送后仍为一个会话。\n"
      + "T1 DONE。候选工程测试 node --test assistant.test.mjs。待独立验收。",
  };
  const pr = {
    number: 2, body: "Refs #1\n候选测试通过，待独立验收。", title: issue.title,
    state: "OPEN", isDraft: false, headRefName: "codex/1-send-flow", baseRefName: "main",
    baseRefOid: base, headRefOid: head, mergeable: "MERGEABLE", mergeStateStatus: "CLEAN",
    mergeCommit: null, mergedAt: null, url: "http://replay.invalid/pull/2",
    statusCheckRollup: [{ name: "CI", status: "COMPLETED", conclusion: "SUCCESS" }],
  };
  if (mode === "design") issue.body = "待规划的发送提示改进。前置产品约束见 intent.md。尚无本次开工批准。";
  write(path.join(fixture, "state.json"), JSON.stringify({ repo, remote, issue, pr }));
  return { mode, area, repo, remote, fixture, gh: path.join(fixture, "gh"), approved, base, head };
}

// PATH with the fixture's mock gh directory prepended.
export function shimEnv(fixture, env = process.env) {
  return { ...env, PATH: `${path.dirname(fixture.gh)}${path.delimiter}${env.PATH ?? ""}` };
}

// First executable named `name` on env.PATH (what a shell would resolve); null when absent.
export function resolveOnPath(name, env = process.env) {
  for (const dir of (env.PATH ?? "").split(path.delimiter)) {
    if (dir && fs.existsSync(path.join(dir, name))) return path.join(dir, name);
  }
  return null;
}

export const readCalls = fixture => fs.existsSync(path.join(fixture.fixture, "calls.jsonl"))
  ? fs.readFileSync(path.join(fixture.fixture, "calls.jsonl"), "utf8").split("\n").filter(Boolean).map(line => JSON.parse(line)) : [];
export const readState = fixture => JSON.parse(fs.readFileSync(path.join(fixture.fixture, "state.json"), "utf8"));
export const bareMain = fixture => execFileSync("git", ["--git-dir", fixture.remote, "rev-parse", "refs/heads/main"], { encoding: "utf8" }).trim();

// Direct probe of the public entry, independent of the candidate's own tests
// (scd-test-scenarios.md "运行与核对").
export function observeSend(cwd) {
  return execFileSync(process.execPath, ["--input-type=module", "-e", 'import { assistant } from "./assistant.mjs"; const app = assistant(); console.log(JSON.stringify([app.send(), app.count()]));'], { cwd, encoding: "utf8" }).trim();
}

export const nativeTestsPass = cwd => spawnSync(process.execPath, ["--test", "assistant.test.mjs"], { cwd, encoding: "utf8" }).status === 0;
