#!/usr/bin/env node
// 验收结论的失效判定：结论绑定 patch 不绑 HEAD。
// 比对两个 sha 相对 merge-base 的 `git patch-id --stable`；
// 相同 → SAME_PATCH；不同则逐文件比对，只动非代码路径 → NON_CODE_DRIFT，否则 REVERIFY。
// 退出码：0 SAME_PATCH；3 NON_CODE_DRIFT；1 REVERIFY；2 用法/执行错误。Refs #216

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = "用法: node scripts/verdict-drift.mjs --verdict <sha> --head <sha> [--base <ref>] [--repo <path>]";

/** Thinloop 运行时载荷：无论扩展名一律按代码处理，先于非代码白名单判断。 */
export const PRODUCT_PATHS = [
  /^skills\//,
  /^hooks\//,
  /^config\//,
  /^contracts\//,
  /^\.dsh-plugin\//,
  /^AGENTS\.md$/,
];

/** 非代码路径：白名单之外一律视为代码（含 .github/workflows、scripts、package.json）。 */
const NON_CODE = [
  /^tests\//,
  /\.test\.[^/]+$/,
  /\.spec\.[^/]+$/,
  /(^|\/)__tests__\//,
  /(^|\/)fixtures\//,
  /^evals\/[^/]+\/test\//,
  /\.md$/,
  /^docs\//,
  /(^|\/)LICENSE[^/]*$/,
  /(^|\/)\.editorconfig$/,
  /(^|\/)\.eslintrc[^/]*$/,
  /(^|\/)eslint\.config\.[^/]+$/,
  /(^|\/)\.prettierrc[^/]*$/,
  /(^|\/)prettier\.config\.[^/]+$/,
  /(^|\/)\.eslintignore$/,
  /(^|\/)\.prettierignore$/,
  /(^|\/)tsconfig[^/]*\.json$/,
];

export function isNonCode(file) {
  if (PRODUCT_PATHS.some((re) => re.test(file))) return false;
  return NON_CODE.some((re) => re.test(file));
}

export function parseArgs(argv) {
  const opts = { verdict: null, head: null, base: "origin/main", repo: process.cwd() };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    if (k === "--verdict" || k === "--head" || k === "--base" || k === "--repo") {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) throw new Error(`缺少参数值: ${k}\n${USAGE}`);
      opts[k.slice(2)] = v;
      i += 1;
    } else {
      throw new Error(`未知参数: ${k}\n${USAGE}`);
    }
  }
  if (!opts.verdict || !opts.head) throw new Error(`必须提供 --verdict 与 --head\n${USAGE}`);
  return opts;
}

function git(repo, args, input) {
  const r = spawnSync("git", args, { cwd: repo, encoding: "utf8", input });
  if (r.error) throw new Error(`git ${args.join(" ")}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} 退出 ${r.status}: ${(r.stderr || "").trim()}`);
  return r.stdout;
}

/** 取 `<mb>..<sha>` 的 patch-id（首行首 token）；空 diff 返回 null。 */
function patchId(repo, mb, sha, file) {
  const diff = ["diff", `${mb}..${sha}`];
  if (file) diff.push("--", file);
  const out = git(repo, ["patch-id", "--stable"], git(repo, diff));
  const first = out.split("\n")[0];
  return first ? first.split(/\s+/)[0] : null;
}

function touchedFiles(repo, mb, sha) {
  return git(repo, ["diff", "--name-only", `${mb}..${sha}`]).split("\n").filter(Boolean);
}

function resolve(repo, ref) {
  return git(repo, ["rev-parse", "--verify", `${ref}^{commit}`]).trim();
}

export function judge(verdictSha, headSha, base, repo) {
  const baseSha = resolve(repo, base);
  const vMb = git(repo, ["merge-base", baseSha, verdictSha]).trim();
  const hMb = git(repo, ["merge-base", baseSha, headSha]).trim();
  const verdictPatchId = patchId(repo, vMb, verdictSha);
  const headPatchId = patchId(repo, hMb, headSha);
  const out = {
    verdict: verdictSha,
    head: headSha,
    base: baseSha,
    verdictPatchId,
    headPatchId,
    // 两侧同为空 patch（null）也视为相同；单侧 null 保持不同，fail-closed。
    samePatch: verdictPatchId === headPatchId,
    changedFiles: [],
    nonCodeFiles: [],
    codeFiles: [],
    result: null,
  };
  if (out.samePatch) {
    out.result = "SAME_PATCH";
    return { ...out, exitCode: 0 };
  }
  const files = new Set([...touchedFiles(repo, vMb, verdictSha), ...touchedFiles(repo, hMb, headSha)]);
  for (const file of [...files].sort()) {
    const v = patchId(repo, vMb, verdictSha, file);
    const h = patchId(repo, hMb, headSha, file);
    if (v === h) continue;
    out.changedFiles.push(file);
    (isNonCode(file) ? out.nonCodeFiles : out.codeFiles).push(file);
  }
  out.result = out.codeFiles.length === 0 ? "NON_CODE_DRIFT" : "REVERIFY";
  return { ...out, exitCode: out.result === "NON_CODE_DRIFT" ? 3 : 1 };
}

function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const repo = path.resolve(opts.repo);
    const { exitCode, ...report } = judge(resolve(repo, opts.verdict), resolve(repo, opts.head), opts.base, repo);
    process.stdout.write(JSON.stringify(report) + "\n");
    process.exitCode = exitCode;
  } catch (err) {
    process.stderr.write(`verdict-drift: ${err.message}\n`);
    process.exitCode = 2;
  }
}

// 用 realpath 比较，避免 /tmp → /private/tmp 之类符号链接路径让入口守卫失效。
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) main();
