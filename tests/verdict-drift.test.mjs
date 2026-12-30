import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "scripts", "verdict-drift.mjs");

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();
}

/** base(main) → feat 分支 → 代码提交 A，返回 {repo, main, a}。 */
function makeRepo() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "verdict-drift-"));
  git(repo, "init", "-q", "-b", "main");
  fs.mkdirSync(path.join(repo, "src"));
  fs.writeFileSync(path.join(repo, "src", "x.mjs"), "export const a = 1;\n");
  fs.writeFileSync(path.join(repo, "README.md"), "# t\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "base");
  git(repo, "checkout", "-q", "-b", "feat");
  fs.writeFileSync(path.join(repo, "src", "y.mjs"), "export const b = 2;\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "A: code");
  const state = { repo, main: git(repo, "rev-parse", "main"), a: git(repo, "rev-parse", "HEAD") };
  test.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  return state;
}

function commit(repo, file, content, msg) {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), content);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", msg);
  return git(repo, "rev-parse", "HEAD");
}

function run(repo, ...args) {
  return spawnSync(process.execPath, [script, "--repo", repo, ...args], { encoding: "utf8" });
}

function runOk(r, code) {
  assert.equal(r.status, code, `status=${r.status} stderr=${r.stderr} stdout=${r.stdout}`);
  const lines = r.stdout.trim().split("\n");
  assert.equal(lines.length, 1, "输出必须是单行 JSON");
  return JSON.parse(lines[0]);
}

test("usage error: missing --head exits 2 and writes stderr", () => {
  const r = spawnSync(process.execPath, [script, "--verdict", "abc"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.ok(r.stderr.length > 0);
  assert.equal(r.stdout.trim(), "");
});

test("entry guard works through a symlinked script path and identical shas are SAME_PATCH", () => {
  const { repo, a } = makeRepo();
  // 走符号链接路径（macOS /tmp → /private/tmp）调用，入口守卫必须仍触发 main()。
  const linkDir = fs.mkdtempSync(path.join(os.tmpdir(), "vd-link-"));
  fs.symlinkSync(script, path.join(linkDir, "verdict-drift.mjs"));
  const r = spawnSync(process.execPath, [path.join(linkDir, "verdict-drift.mjs"), "--repo", repo, "--verdict", a, "--head", a, "--base", "main"], { encoding: "utf8" });
  fs.rmSync(linkDir, { recursive: true, force: true });
  const out = runOk(r, 0);
  assert.equal(out.result, "SAME_PATCH");
  assert.equal(out.verdict, a);
  assert.equal(out.head, a);
});

test("usage error: unknown sha exits 2", () => {
  const { repo, a } = makeRepo();
  const r = run(repo, "--verdict", a, "--head", "0".repeat(40));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /fatal|unknown|ambiguous|bad revision/i);
});

test("(d) rebase onto new unrelated main commit keeps the same patch → SAME_PATCH exit 0", () => {
  const { repo, a } = makeRepo();
  const before = a;
  git(repo, "checkout", "-q", "main");
  commit(repo, "unrelated.txt", "x\n", "main: unrelated");
  git(repo, "checkout", "-q", "feat");
  git(repo, "rebase", "-q", "main");
  const after = git(repo, "rev-parse", "HEAD");
  assert.notEqual(after, before, "rebase 必须改变 sha");
  const out = runOk(run(repo, "--verdict", before, "--head", after, "--base", "main"), 0);
  assert.equal(out.result, "SAME_PATCH");
  assert.equal(out.samePatch, true);
  assert.equal(out.verdictPatchId, out.headPatchId);
  assert.deepEqual(out.changedFiles, []);
  assert.deepEqual(out.nonCodeFiles, []);
  assert.deepEqual(out.codeFiles, []);
});

test("(a) only a test file changed → NON_CODE_DRIFT exit 3 with nonCodeFiles", () => {
  const { repo, a } = makeRepo();
  const head = commit(repo, "tests/x.test.mjs", "import test from 'node:test';\n", "test only");
  const out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 3);
  assert.equal(out.result, "NON_CODE_DRIFT");
  assert.equal(out.samePatch, false);
  assert.deepEqual(out.nonCodeFiles, ["tests/x.test.mjs"]);
  assert.deepEqual(out.codeFiles, []);
  assert.deepEqual(out.changedFiles, ["tests/x.test.mjs"]);
});

test("(c) only README.md changed → NON_CODE_DRIFT exit 3", () => {
  const { repo, a } = makeRepo();
  const head = commit(repo, "README.md", "# changed\n", "docs only");
  const out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 3);
  assert.equal(out.result, "NON_CODE_DRIFT");
  assert.deepEqual(out.nonCodeFiles, ["README.md"]);
  assert.deepEqual(out.codeFiles, []);
});

test("(b) only src/x.mjs changed → REVERIFY exit 1 with codeFiles", () => {
  const { repo, a } = makeRepo();
  const head = commit(repo, "src/x.mjs", "export const a = 2;\n", "code");
  const out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 1);
  assert.equal(out.result, "REVERIFY");
  assert.deepEqual(out.codeFiles, ["src/x.mjs"]);
  assert.deepEqual(out.nonCodeFiles, []);
});

test("mixed tests + src in one commit → REVERIFY with both lists separated", () => {
  const { repo, a } = makeRepo();
  fs.writeFileSync(path.join(repo, "src", "x.mjs"), "export const a = 3;\n");
  const head = commit(repo, "tests/x.test.mjs", "import test from 'node:test';\n", "mixed");
  const out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 1);
  assert.equal(out.result, "REVERIFY");
  assert.deepEqual(out.codeFiles, ["src/x.mjs"]);
  assert.deepEqual(out.nonCodeFiles, ["tests/x.test.mjs"]);
  assert.deepEqual(out.changedFiles.sort(), ["src/x.mjs", "tests/x.test.mjs"]);
});

test("package.json and .github/workflows count as code (conservative)", () => {
  const { repo, a } = makeRepo();
  const head = commit(repo, ".github/workflows/ci.yml", "name: ci\n", "ci");
  const out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 1);
  assert.equal(out.result, "REVERIFY");
  assert.deepEqual(out.codeFiles, [".github/workflows/ci.yml"]);
});

// M1：Thinloop 运行时载荷无论扩展名一律按代码。
test("product paths (skills/**, AGENTS.md) are code even when .md", () => {
  const { repo, a } = makeRepo();
  const head = commit(repo, "skills/scd-next/SKILL.md", "# scd-next\n", "skill md only");
  let out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 1);
  assert.equal(out.result, "REVERIFY");
  assert.deepEqual(out.codeFiles, ["skills/scd-next/SKILL.md"]);
  assert.deepEqual(out.nonCodeFiles, []);

  const head2 = commit(repo, "AGENTS.md", "# rules\n", "agents md only");
  out = runOk(run(repo, "--verdict", a, "--head", head2, "--base", "main"), 1);
  assert.equal(out.result, "REVERIFY");
  assert.ok(out.codeFiles.includes("AGENTS.md"));
  assert.ok(out.codeFiles.includes("skills/scd-next/SKILL.md"));
});

test("real-history replay of #206: AGENTS.md + skills/*/SKILL.md + tests must be REVERIFY", () => {
  // 复刻 #206 的文件布局（不依赖 thinloop 仓）：全部是 .md + 一个 tests 文件。
  const { repo, a } = makeRepo();
  commit(repo, "AGENTS.md", "# rules\n", "agents");
  commit(repo, "skills/scd-agents-rules/SKILL.md", "# skill\n", "skill");
  commit(repo, "skills/scd-agents-rules/references/rules.md", "# ref\n", "ref");
  commit(repo, "skills/scd-agents-rules/assets/x.md", "# asset\n", "asset");
  const head = commit(repo, "tests/agents-rules-contract.test.mjs", "test();\n", "tests");
  const out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 1);
  assert.equal(out.result, "REVERIFY");
  for (const f of ["AGENTS.md", "skills/scd-agents-rules/SKILL.md", "skills/scd-agents-rules/references/rules.md", "skills/scd-agents-rules/assets/x.md"]) {
    assert.ok(out.codeFiles.includes(f), `产品路径必须归代码: ${f}`);
    assert.ok(!out.nonCodeFiles.includes(f), `产品路径不得归非代码: ${f}`);
  }
  assert.deepEqual(out.nonCodeFiles, ["tests/agents-rules-contract.test.mjs"]);
});

test("docs/x.md and README.md stay NON_CODE_DRIFT (whitelist unchanged outside product paths)", () => {
  const { repo, a } = makeRepo();
  const head = commit(repo, "docs/x.md", "# d\n", "docs");
  let out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 3);
  assert.equal(out.result, "NON_CODE_DRIFT");
  assert.deepEqual(out.nonCodeFiles, ["docs/x.md"]);
  const head2 = commit(repo, "README.md", "# r\n", "readme");
  out = runOk(run(repo, "--verdict", a, "--head", head2, "--base", "main"), 3);
  assert.equal(out.result, "NON_CODE_DRIFT");
  assert.deepEqual(out.nonCodeFiles, ["README.md", "docs/x.md"]);
});

// L2：双侧空 patch 相同；单侧 null fail-closed。
test("both sides empty patch (verdict == head with no diff) is SAME_PATCH exit 0", () => {
  const { repo, main } = makeRepo();
  const out = runOk(run(repo, "--verdict", main, "--head", main, "--base", "main"), 0);
  assert.equal(out.result, "SAME_PATCH");
  assert.equal(out.samePatch, true);
  assert.equal(out.verdictPatchId, null);
  assert.equal(out.headPatchId, null);
});

test("verdict sha equals merge-base (empty) while head has work stays REVERIFY (fail-closed)", () => {
  const { repo, main, a } = makeRepo();
  const out = runOk(run(repo, "--verdict", main, "--head", a, "--base", "main"), 1);
  assert.equal(out.result, "REVERIFY");
  assert.equal(out.verdictPatchId, null);
  assert.deepEqual(out.codeFiles, ["src/y.mjs"]);
  assert.deepEqual(out.changedFiles, ["src/y.mjs"]);
});

test("non-code classification covers lint/config paths without touching code", () => {
  const { repo, a } = makeRepo();
  const head = commit(repo, "tsconfig.json", "{}\n", "tsconfig");
  const out = runOk(run(repo, "--verdict", a, "--head", head, "--base", "main"), 3);
  assert.deepEqual(out.nonCodeFiles, ["tsconfig.json"]);
});
