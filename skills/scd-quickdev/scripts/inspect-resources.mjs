#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// A snapshot is never a cleanup permit. Never fetch objects or refresh the index.
const gitEnv = { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0" };
for (const key of Object.keys(gitEnv)) {
  if (/^GIT_TRACE/i.test(key)) delete gitEnv[key];
}
// Override trace targets inherited from system/global Git configuration too.
Object.assign(gitEnv, { GIT_TRACE2: "0", GIT_TRACE2_EVENT: "0", GIT_TRACE2_PERF: "0" });

function git(cwd, args, allowOne = false) {
  const result = spawnSync("git", ["--no-optional-locks", "--no-replace-objects",
    "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", ...args], {
    cwd, timeout: 30000, maxBuffer: 16 * 1024 * 1024,
    env: gitEnv,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.stderr?.length) throw new Error("Git 盘点不完整");
  if (allowOne && result.status === 1) return null;
  if (result.status !== 0) throw new Error("Git 盘点失败");
  return new TextDecoder("utf-8", { fatal: true }).decode(result.stdout);
}

function pathState(target) {
  let cursor = path.parse(target).root;
  try {
    for (const segment of target.slice(cursor.length).split(path.sep)) {
      cursor = path.join(cursor, segment);
      const stat = fs.lstatSync(cursor);
      if (stat.isSymbolicLink()) return "LINK";
      if (!stat.isDirectory()) {
        if (cursor !== target || !stat.isFile()) return "UNKNOWN";
        if (stat.nlink !== 1) return "LINK";
      }
    }
    return "PRESENT";
  } catch (error) {
    return error.code === "ENOENT" ? "ABSENT" : "UNKNOWN";
  }
}

function processState(pid) {
  try {
    process.kill(pid, 0); // Signal 0 probes existence without stopping the process.
    return "PRESENT";
  } catch (error) {
    return error.code === "ESRCH" ? "ABSENT" : "UNKNOWN";
  }
}

function checked(input, keys) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(key => !keys.includes(key))) throw new Error("无效的登记字段");
  return input;
}

function exactPath(p) {
  if (typeof p !== "string" || !path.isAbsolute(p) || p.includes("\0") || path.resolve(p) !== p) {
    throw new Error("需要规范化绝对路径");
  }
  return p;
}

function registry() {
  return git(".", ["worktree", "list", "--porcelain", "-z"]).split("\0\0").filter(Boolean).map(record => {
    const fields = new Map(record.split("\0").map(field => {
      const split = field.indexOf(" ");
      return split < 0 ? [field, ""] : [field.slice(0, split), field.slice(split + 1)];
    }));
    return {
      path: path.normalize(fields.get("worktree")), branch: fields.get("branch") ?? null,
      head: fields.get("HEAD") ?? null, locked: fields.has("locked"), prunable: fields.has("prunable"),
    };
  });
}

// A copied linked-worktree .git file may still point at a sibling with the same HEAD.
function linked(tree, common) {
  const marker = path.join(tree.path, ".git");
  if (pathState(marker) !== "PRESENT" || !fs.lstatSync(marker).isFile()) return false;
  const pointer = fs.readFileSync(marker, "utf8").replace(/\r?\n$/, "");
  if (!pointer.startsWith("gitdir: ")) return false;
  const admin = path.resolve(tree.path, pointer.slice(8));
  const back = path.join(admin, "gitdir");
  if (path.dirname(admin) !== path.join(common, "worktrees") || pathState(back) !== "PRESENT" ||
      !fs.lstatSync(back).isFile()) return false;
  const target = fs.readFileSync(back, "utf8").replace(/\r?\n$/, "");
  return path.resolve(admin, target) === marker &&
    path.normalize(git(tree.path, ["rev-parse", "--show-toplevel"]).slice(0, -1)) === tree.path &&
    git(tree.path, ["rev-parse", "HEAD"]).trim() === tree.head &&
    (git(tree.path, ["symbolic-ref", "-q", "HEAD"], true)?.trim() ?? null) === tree.branch;
}

function changes(cwd, reasons) {
  // Even ls-files can touch sharedindex.*. Reject possible split indexes before reading them.
  const admin = git(cwd, ["rev-parse", "--absolute-git-dir"]).slice(0, -1);
  if (fs.readdirSync(admin).some(name => name.startsWith("sharedindex."))) {
    reasons.push("split-index");
    return;
  }
  // A configured clean/process filter could run arbitrary programs during status.
  const keys = git(cwd, ["config", "--name-only", "-z", "--get-regexp", "^filter\\..*\\.(clean|process)$"], true);
  const filters = (keys ?? "").split("\0").filter(Boolean).flatMap(key => ["-c", key + "="]);
  const index = git(cwd, ["ls-files", "-v", "--stage", "-z"]).split("\0");
  if (index.some(line => /^[a-zS] |^. (120000|160000) /.test(line))) reasons.push("special-index");
  const rows = git(cwd, [...filters, "status", "--porcelain=v1", "--no-renames",
    "--ignored=matching", "--untracked-files=normal", "--ignore-submodules=all", "-z"]).split("\0");
  const flags = new Set(rows.filter(Boolean).map(row =>
    row.startsWith("!!") ? "ignored" : row.startsWith("??") ? "untracked" : "tracked"));
  reasons.push(...flags);
}

function identifier(value) {
  return typeof value === "string" && value.length > 0 && value.trim() === value &&
    !value.includes("\0") && value.toLowerCase() !== "unknown";
}

// Compare the caller's live claims with each other and with this local snapshot.
// This is advisory only. It never starts, retries, or cancels a job.
function coordinate(input, paths, processes) {
  const claimKeys = ["issue", "operation", "writes"];
  const { issue, operation, writes, peers, owners, intent, job, effect, monitor } =
    checked(input, [...claimKeys, "peers", "owners", "intent", "job", "effect", "monitor"]);
  const blocked = reason => ({ action: "BLOCKED", reason });
  if (intent === "paused") return { action: "PAUSED", reason: "await-resume" };
  if (!Array.isArray(owners) || owners.length !== 1 || !identifier(owners[0])) return blocked("owner");
  if (!["run", "cancelled", "finished"].includes(intent)) return blocked("intent");
  if (!["new", "healthy", "stopped"].includes(job)) return blocked("job");
  if (!["none", "applied"].includes(effect)) return blocked("reconcile-effect");
  if (!["clear", "running"].includes(monitor)) return blocked("monitor");
  if (job === "healthy" && intent === "run") {
    if (processes.some(p => p.state !== "PRESENT")) return blocked("check-processes");
    return { action: "FOLLOW", reason: "existing-job" };
  }
  if (monitor !== "clear") return blocked("monitor");
  if (processes.some(p => p.state !== "ABSENT")) return blocked("check-processes");
  if (intent !== "run") {
    // Durable write targets need an identity but need not be scheduled for removal.
    if (!valid(input, identifier)) return blocked("check-targets");
    return job === "stopped" ? { action: "STOPPED", reason: intent } : blocked("check-stop");
  }
  if (effect === "applied") return { action: "VERIFY_ONLY", reason: "already-applied" };

  function target(value) {
    if (!identifier(value)) return false;
    if (path.isAbsolute(value)) {
      return paths.some(p => p.path === value && ["PRESENT", "ABSENT"].includes(p.state));
    }
    return !value.includes("\\") &&
      value.split("/").every(part => identifier(part) && part !== "." && part !== "..");
  }
  function valid(claim, checkTarget = target) {
    return Number.isSafeInteger(claim.issue) && claim.issue > 0 && identifier(claim.operation) &&
      Array.isArray(claim.writes) && claim.writes.length > 0 && claim.writes.every(checkTarget);
  }
  // Compare by segment, conservatively serializing case and Unicode variants.
  const key = value => value.replaceAll("\\", "/").normalize().toLowerCase().replace(/\/$/, "") + "/";
  if (!valid(input) || !Array.isArray(peers) || !peers.every(peer => valid(checked(peer, claimKeys)))) {
    return blocked("check-targets");
  }
  const targets = writes.map(key);
  for (const peer of peers) {
    if (peer.issue === issue || key(peer.operation) === key(operation)) return { action: "DEFER", reason: "duplicate" };
    if (peer.writes.map(key).some(b => targets.some(a => a.startsWith(b) || b.startsWith(a)))) {
      return { action: "DEFER", reason: "overlap" };
    }
  }
  return job === "new" ? { action: "START", reason: "isolated" } : { action: "RETRY", reason: "no-effect" };
}

function hasCommit(oid, baseline) {
  if (typeof oid !== "string" || oid.length !== baseline.head.length || !/^[0-9a-f]+$/.test(oid)) return false;
  try {
    return git(".", ["cat-file", "-t", oid]).trim() === "commit";
  } catch {
    return false; // Missing objects or incomplete inspection cannot substantiate a claim.
  }
}

// Compare a receipt with the checkout where the verifier ran the real entry.
// Matching labels cannot establish what ran or prove an external result.
function acceptanceState(input, baseline) {
  const { base, head, expectedEntry, observedEntry } =
    checked(input, ["base", "head", "expectedEntry", "observedEntry"]);
  const reasons = [];
  if (!identifier(expectedEntry) || expectedEntry !== observedEntry) reasons.push("entry");
  try {
    if (!baseline || base !== baseline.head || !hasCommit(base, baseline)) {
      reasons.push("base");
    }
    if (head !== git(".", ["rev-parse", "--verify", "HEAD^{commit}"]).trim()) reasons.push("head");
    if (!reasons.length) changes(".", reasons);
  } catch {
    reasons.push("inspection-incomplete");
  }
  return { state: reasons.length ? "BLOCKED" : "MATCH", reasons };
}

// Use original claims: an unregistered worktree no longer reports its branch.
function cleanupState(input, worktrees, report) {
  const { branches } = checked(input, ["branches"]);
  const reasons = [];
  const tasks = worktrees.filter(w => w.scope === "task");
  const history = worktrees.filter(w => w.scope === "history").map(w => w.path);
  if (!report.base || !Array.isArray(branches) ||
      !(tasks.length || branches.length || report.paths.length || report.processes.length)) {
    return { state: "BLOCKED", reasons: ["incomplete-inventory"], history };
  }
  const primary = report.worktrees[0];
  if (primary.branch !== report.base.ref || primary.head !== report.base.head ||
      path.normalize(git(".", ["rev-parse", "--show-toplevel"]).slice(0, -1)) !== primary.path ||
      pathState(primary.path) !== "PRESENT") reasons.push("primary-checkout");
  const commits = new Set([report.base.head, ...tasks.map(w => w.head)]);
  for (const oid of commits) {
    if (!hasCommit(oid, report.base)) {
      reasons.push("unverified-commit");
      break;
    }
  }
  if (report.worktrees.some(w => w.scope === "task" && w.state !== "UNREGISTERED")) reasons.push("worktree");
  const refs = new Set([...branches, ...tasks.map(w => w.branch).filter(b => b !== null)]);
  for (const ref of refs) {
    if (typeof ref !== "string" || !ref.startsWith("refs/heads/") ||
        git(".", ["check-ref-format", ref], true) === null) {
      reasons.push("invalid-branch");
      break;
    }
  }
  if (report.branches.some(b => refs.has(b.ref)) || report.worktrees.some(w => refs.has(w.branch))) {
    reasons.push("branch");
  }
  if (report.paths.some(p => p.state !== "ABSENT")) reasons.push("path");
  if (report.processes.some(p => p.state !== "ABSENT")) reasons.push("process");
  if ((report.coordination || report.processes.length) && report.coordination?.action !== "STOPPED") {
    reasons.push("coordination");
  }
  return { state: reasons.length ? "BLOCKED" : "CLEAR", reasons, history };
}

function inspect(input) {
  const { base, worktrees = [], paths = [], pids = [], coordination, acceptance, cleanup } =
    checked(input, ["base", "worktrees", "paths", "pids", "coordination", "acceptance", "cleanup"]);
  if (![worktrees, paths, pids].every(Array.isArray) ||
      pids.some(pid => !Number.isInteger(pid) || pid < 1 || pid > 2147483647) ||
      (base !== undefined && (typeof base !== "string" || !/^refs\/(heads|remotes)\//.test(base)))) {
    throw new Error("无效的资源登记或基准引用");
  }
  const claims = new Map();
  for (const item of worktrees) {
    const { path: target, scope } = checked(item, ["path", "branch", "head", "scope"]);
    if (!["task", "history"].includes(scope) || claims.has(exactPath(target))) {
      throw new Error("工作树归属不明或重复登记");
    }
    claims.set(target, item);
  }
  const trees = registry();
  const branches = git(".", ["for-each-ref", "--format=%(refname) %(objectname)", "refs/heads", "refs/remotes"])
    .split("\n").filter(Boolean).map(row => {
      const [ref, head] = row.split(" ");
      return { ref, head };
    });
  const baseline = branches.find(b => b.ref === base) ?? null;
  const common = git(".", ["rev-parse", "--path-format=absolute", "--git-common-dir"]).slice(0, -1);
  const protectedBranch = base?.replace(/^refs\/remotes\/[^/]+\//, "refs/heads/");
  const results = trees.map((tree, i) => {
    const claim = claims.get(tree.path);
    if (!claim) return { ...tree, scope: null, state: "UNSCOPED", reasons: [] };
    claims.delete(tree.path);
    const reasons = [];
    if (!i || tree.branch === protectedBranch) reasons.push("protected");
    if (tree.locked) reasons.push("locked");
    if (tree.prunable) reasons.push("prunable");
    if (!baseline) reasons.push("base-unknown");
    if (tree.branch !== claim.branch) reasons.push("branch-changed");
    if (!tree.head || tree.head !== claim.head) reasons.push("head-changed");
    if (trees.some(other => other.path.startsWith(tree.path + path.sep) ||
        tree.path.startsWith(other.path + path.sep))) reasons.push("nested");
    if (!reasons.length) {
      try {
        if (!linked(tree, common)) {
          reasons.push("path-mismatch");
        } else {
          if (git(".", ["merge-base", "--is-ancestor", tree.head, baseline.head], true) === null) {
            reasons.push("not-ancestor");
          }
          changes(tree.path, reasons);
        }
      } catch {
        reasons.push("inspection-incomplete");
      }
    }
    return { ...tree, scope: claim.scope, state: reasons.length ? "HOLD" : "REVIEW", reasons };
  });
  for (const claim of claims.values()) {
    results.push({ path: claim.path, scope: claim.scope, branch: null, head: null,
      state: "UNREGISTERED", reasons: ["check-path"] });
  }
  const targets = cleanup === undefined ? paths :
    [...new Set([...paths, ...worktrees.filter(w => w.scope === "task").map(w => w.path)])];
  const report = { base: baseline, worktrees: results, branches,
    paths: targets.map(p => ({ path: p, state: pathState(exactPath(p)) })),
    processes: pids.map(pid => ({ pid, state: processState(pid) })) };
  if (coordination !== undefined) report.coordination = coordinate(coordination, report.paths, report.processes);
  if (acceptance !== undefined) report.acceptance = acceptanceState(acceptance, baseline);
  if (cleanup !== undefined) report.cleanup = cleanupState(cleanup, worktrees, report);
  return report;
}

try {
  for (const key of ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE",
    "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE"]) {
    if (process.env[key] !== undefined) throw new Error("Git 环境重定向");
  }
  if (process.argv.length !== 2) throw new Error("仅支持标准输入 JSON");
  const data = process.stdin.isTTY ? "" : fs.readFileSync(0, "utf8").trim();
  process.stdout.write(JSON.stringify(inspect(data ? JSON.parse(data) : {})) + "\n");
} catch (error) {
  process.stderr.write(error instanceof SyntaxError ? "无效的 JSON\n" : "资源盘点失败，请核对仓库与登记信息\n");
  process.exitCode = 1;
}
