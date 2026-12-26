import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../skills/scd-quickdev/scripts/inspect-resources.mjs", import.meta.url));

function fixture(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "resource-test-")));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, "repo");
  fs.mkdirSync(repo);
  const git = (...args) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgSign=false", "-c", "core.hooksPath=" + path.join(dir, "no-hooks"), ...args],
  { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-b", "main");
  fs.writeFileSync(path.join(repo, ".gitignore"), "private/\n");
  git("add", ".");
  git("commit", "-m", "base");
  const head = git("rev-parse", "HEAD");
  const base = "refs/heads/main";
  const tree = (name, target = path.join(dir, name)) => {
    git("worktree", "add", "-b", name, target);
    return { path: target, branch: "refs/heads/" + name, scope: "task", head };
  };
  function run(input, env = process.env) {
    return spawnSync(process.execPath, [cli], { cwd: repo, env, input: JSON.stringify(input), encoding: "utf8" });
  }
  function inspect(worktrees, rest = {}) {
    const result = run({ base, worktrees, ...rest });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  return { dir, git, base, repo, head, tree, run, inspect };
}

test("A1/A4: mixed inventory checks only selected trees and leaves indexes, refs and files intact", t => {
  const { dir, git, repo, base, head, tree, inspect } = fixture(t);
  const owned = tree("task", path.join(dir, "任务 空格" + (process.platform === "win32" ? "" : "\nline")));
  const older = { ...tree("past"), scope: "history" };
  const sibling = tree("peer");
  const ignored = tree("evidence");
  fs.mkdirSync(path.join(ignored.path, "private"));
  fs.writeFileSync(path.join(ignored.path, "private", "note"), "keep");
  fs.writeFileSync(path.join(sibling.path, "peer-note"), "peer");
  const protectedMain = { scope: "task", path: repo, branch: base, head };
  const snapshot = () => [git("worktree", "list", "--porcelain", "-z"), git("show-ref"),
    ...[owned, older, ignored, sibling].map(x => {
      const index = git("-C", x.path, "rev-parse", "--git-path", "index");
      return fs.readFileSync(index);
    })];
  const before = snapshot();
  const report = inspect([owned, older, ignored, protectedMain]);
  const find = item => report.worktrees.find(w => w.path === item.path);
  assert.equal(find(owned).state, "REVIEW");
  assert.equal(find(older).scope, "history");
  assert.equal(find(older).state, "REVIEW");
  assert.equal(find(sibling).state, "UNSCOPED");
  assert.equal(find(protectedMain).state, "HOLD");
  assert.ok(find(ignored).reasons.includes("ignored"));
  assert.equal(JSON.stringify(report).includes("peer-note"), false);
  assert.deepEqual(before, snapshot());
  assert.equal(fs.readFileSync(path.join(ignored.path, "private", "note"), "utf8"), "keep");
  assert.deepEqual(report.base, { ref: base, head });
  assert.ok(report.branches.some(b => b.ref === older.branch && b.head === head));
});

test("A2: refuse drift, missing evidence, unmerged changes, locks, nesting and dirty states", t => {
  const { dir, git, tree, inspect } = fixture(t);
  const w = tree("review");
  const row = (claim = w, rest) => inspect([claim], rest).worktrees.find(r => r.path === w.path);
  assert.equal(row(w, { base: "refs/heads/missing" }).state, "HOLD");
  assert.equal(row({ ...w, branch: "refs/heads/wrong" }).state, "HOLD");
  git("-C", w.path, "commit", "--allow-empty", "-m", "advance");
  assert.ok(row().reasons.includes("head-changed"));
  w.head = git("-C", w.path, "rev-parse", "HEAD");
  assert.ok(row().reasons.includes("not-ancestor"));
  git("merge", "--ff-only", w.head);
  assert.equal(row().state, "REVIEW");
  git("worktree", "lock", w.path);
  assert.ok(row().reasons.includes("locked"));
  git("worktree", "unlock", w.path);
  const file = path.join(w.path, "local");
  fs.writeFileSync(file, "untracked");
  assert.ok(row().reasons.includes("untracked"));
  git("-C", w.path, "add", "local");
  assert.ok(row().reasons.includes("tracked"));
  fs.writeFileSync(file, "unsaved");
  assert.equal(row().state, "HOLD");
  tree("nested", path.join(w.path, "child"));
  assert.ok(row().reasons.includes("nested"));
  assert.equal(fs.readFileSync(file, "utf8"), "unsaved");
  const unregistered = { ...w, path: dir };
  assert.ok(inspect([unregistered]).worktrees.some(x => x.path === dir && x.state === "UNREGISTERED"));
});

test("A3/A4: terminal check distinguishes Git removal, disk residue and process existence", t => {
  const { dir, git, tree, inspect, run } = fixture(t);
  const w = tree("review");
  const paths = [w.path, dir];
  const pids = [process.pid];
  git("worktree", "remove", w.path);
  let result = inspect([w], { paths, pids });
  assert.equal(result.worktrees.find(x => x.path === w.path).state, "UNREGISTERED");
  assert.deepEqual(result.paths.map(p => p.state), ["ABSENT", "PRESENT"]);
  assert.equal(result.processes[0].state, "PRESENT");
  fs.mkdirSync(w.path);
  result = inspect([w], { paths });
  assert.equal(result.paths[0].state, "PRESENT");
  const link = path.join(dir, "link");
  fs.symlinkSync(w.path, link, "junction");
  assert.deepEqual(inspect([], { paths: [link, path.join(link, "child")] }).paths.map(x => x.state), ["LINK", "LINK"]);
  for (const invalid of [{ pids: [0] }, { paths: ["relative"] }, { worktrees: [w, w] },
    { worktrees: [{ ...w, scope: "unknown" }] }, { base: "HEAD; touch BAD" }, { trees: [] }]) {
    assert.notEqual(run(invalid).status, 0);
  }
});

test("A2/A4: mismatched gitdir with identical HEAD and stale registrations never reach REVIEW", t => {
  const { dir, tree, inspect } = fixture(t);
  const w = tree("target");
  const peer = tree("other");
  fs.copyFileSync(path.join(peer.path, ".git"), path.join(w.path, ".git"));
  const row = () => inspect([w]).worktrees.find(r => r.path === w.path);
  assert.equal(row().state, "HOLD");
  fs.renameSync(w.path, path.join(dir, "moved"));
  assert.ok(row().reasons.includes("prunable"));
});

test("A4: status cannot trigger configured clean filters; detached work requires an exact head", t => {
  const { dir, git, head, inspect } = fixture(t);
  const w = { scope: "task", branch: null, head, path: path.join(dir, "detached") };
  git("worktree", "add", "--detach", w.path, head);
  const row = entry => inspect([entry]).worktrees.find(r => r.path === w.path);
  assert.equal(row(w).state, "REVIEW");
  assert.equal(row({ ...w, head: undefined }).state, "HOLD");
  git("config", "filter.unexpected.clean", "touch filter-ran; cat");
  fs.writeFileSync(path.join(w.path, ".gitattributes"), ".gitignore filter=unexpected\n");
  fs.appendFileSync(path.join(w.path, ".gitignore"), "another\n");
  assert.equal(row(w).state, "HOLD");
  assert.equal(fs.existsSync(path.join(w.path, "filter-ran")), false);
});

test("A2: a remote tracking base protects the corresponding local branch and redirects are rejected", t => {
  const { dir, git, head, tree, inspect, run } = fixture(t);
  const w = tree("release");
  const base = "refs/remotes/origin/release";
  git("update-ref", base, head);
  assert.ok(inspect([w], { base }).worktrees.find(r => r.path === w.path).reasons.includes("protected"));
  for (const key of ["GIT_WORK_TREE", "GIT_DIR", "GIT_INDEX_FILE"]) {
    assert.notEqual(run({ base, worktrees: [w] }, { ...process.env, [key]: dir }).status, 0);
  }
});

test("A2: worktrees nested directly inside the main checkout require review", t => {
  const { repo, tree, inspect } = fixture(t);
  const child = tree("child", path.join(repo, "nested"));
  const row = inspect([child]).worktrees.find(w => w.path === child.path);
  assert.equal(row.state, "HOLD");
  assert.ok(row.reasons.includes("nested"));
});

test("A4: do not refresh shared index timestamps or emit Git tracing files", t => {
  const { dir, tree, run, git, base } = fixture(t);
  const w = tree("split");
  git("-C", w.path, "update-index", "--split-index");
  const admin = git("-C", w.path, "rev-parse", "--absolute-git-dir");
  const shared = fs.readdirSync(admin).filter(n => n.startsWith("sharedindex.")).map(n => path.join(admin, n));
  assert.ok(shared.length > 0);
  const times = () => shared.map(f => fs.statSync(f, { bigint: true }).mtimeNs);
  const before = times();
  const global = path.join(dir, "global");
  const trace = path.join(dir, "events");
  git("config", "--file", global, "trace2.perfTarget", trace);
  for (const extra of [{ GIT_TRACE2_EVENT: trace }, { GIT_TRACE: trace }, { GIT_CONFIG_GLOBAL: global }]) {
    const r = run({ base, worktrees: [w] }, { ...process.env, ...extra });
    assert.deepEqual(times(), before);
    assert.equal(fs.existsSync(trace), false);
    assert.equal(r.status, 0, r.stderr);
    const row = JSON.parse(r.stdout).worktrees.find(x => x.path === w.path);
    assert.equal(row.state, "HOLD");
    assert.ok(row.reasons.includes("split-index"));
  }
});

function coordinator(t) {
  const { run } = fixture(t);
  return (overrides, expected, pids = []) => {
    const coordination = {
      issue: 11, operation: "publish-a", writes: ["db/test", "host/a/port/8080"],
      peers: [], owners: ["lane-a"], intent: "run", job: "new", effect: "none",
      monitor: "clear", ...overrides,
    };
    const result = run({ coordination, pids });
    const report = result.stdout && JSON.parse(result.stdout);
    assert.equal(report?.coordination?.action, expected, JSON.stringify({ overrides, error: result.stderr }));
    assert.equal(result.status, 0);
    assert.deepEqual(Object.keys(report.coordination).sort(), ["action", "reason"]);
    assert.ok(report.coordination.reason);
    return report;
  };
}

test("B1 P0: temporary conflicts cover duplicate issues, operations and nested write targets", t => {
  const check = coordinator(t);
  const peer = { issue: 12, operation: "publish-b", writes: ["db/test2"] };
  for (const conflict of [
    { issue: 11 }, { operation: "publish-a" }, { writes: ["host/a/port/8080"] },
    { writes: ["db/test/table"] }, { writes: ["db"] },
  ]) {
    check({ peers: [peer, { ...peer, ...conflict }] }, "DEFER");
  }
  check({ peers: [peer] }, "START");
  check({ peers: [{ ...peer, writes: [] }] }, "BLOCKED");
  check({ writes: ["db/../db/test"] }, "BLOCKED");
  check({ peers: undefined }, "BLOCKED");
  check({ writes: ["unknown"] }, "BLOCKED");
  check({ job: "stopped", peers: [{ ...peer, writes: ["DB/test"] }] }, "DEFER");
});

test("B2 P0: reconcile job and effect before retry, never replay after pause", t => {
  const check = coordinator(t);
  check({ job: "healthy" }, "FOLLOW", [process.pid]);
  check({ job: "healthy", monitor: "running" }, "FOLLOW", [process.pid]);
  check({ job: "healthy", effect: "applied" }, "FOLLOW", [process.pid]);
  check({ job: "stopped", effect: "applied" }, "VERIFY_ONLY");
  check({ job: "stopped", effect: "partial" }, "BLOCKED");
  check({ job: "stopped", effect: "unknown" }, "BLOCKED");
  check({ job: "unknown" }, "BLOCKED");
  check({ job: "stopped", effect: undefined }, "BLOCKED");
  check({ intent: "paused", job: "healthy", monitor: "running" }, "PAUSED", [process.pid]);
  check({ intent: "paused", job: "stopped" }, "PAUSED");
  check({ intent: "paused", effect: "applied" }, "PAUSED");
});

test("B3 P0: cancellation and handoff require actual quiescence and one accountable owner", t => {
  const check = coordinator(t);
  const stopped = { job: "stopped" };
  const cancelled = { ...stopped, intent: "cancelled" };
  const report = check(cancelled, "BLOCKED", [process.pid]);
  assert.deepEqual(report.processes, [{ pid: process.pid, state: "PRESENT" }]);
  check({ ...cancelled, monitor: "running" }, "BLOCKED");
  check({ ...cancelled, job: "unknown" }, "BLOCKED");
  check(cancelled, "STOPPED");
  check({ ...stopped, intent: "finished", monitor: "running" }, "BLOCKED");
  check({ ...stopped, monitor: "unknown" }, "BLOCKED");
  check({ ...stopped, owners: [] }, "BLOCKED");
  check({ ...stopped, owners: ["old", "new"] }, "BLOCKED");
  check(stopped, "BLOCKED", [process.pid]);
  check({ ...stopped, owners: ["new"] }, "RETRY");
});

test("B1 P0: compare authorized local roots by segment and refuse aliases", t => {
  const { dir, repo, run } = fixture(t);
  const check = (target, paths, expected) => {
    const coordination = {
      issue: 11, operation: "build", writes: [repo],
      peers: [{ issue: 12, operation: "check", writes: [target] }],
      owners: ["lane-a"], intent: "run", job: "new", effect: "none", monitor: "clear",
    };
    const result = run({ paths, coordination });
    assert.equal(result.stdout && JSON.parse(result.stdout).coordination.action, expected);
  };
  check(dir, [dir, repo], "DEFER");
  const other = repo + "2";
  check(other, [repo], "BLOCKED");
  check(other, [repo, other], "START");
  fs.symlinkSync(repo, other, "junction");
  check(other, [repo, other], "BLOCKED");
});

test("B3: a live monitor contradicts a stop claim until the same PID is gone", async t => {
  const check = coordinator(t);
  const monitor = spawn(process.execPath, ["-e", "process.stdin.resume()"], { stdio: ["pipe", "ignore", "ignore"] });
  const closed = once(monitor, "close");
  const finished = { job: "stopped", intent: "finished" };
  try {
    check(finished, "BLOCKED", [monitor.pid]);
  } finally {
    monitor.stdin.end();
    assert.deepEqual(await closed, [0, null]);
  }
  const report = check(finished, "STOPPED", [monitor.pid]);
  assert.equal(report.processes[0].state, "ABSENT");
});

test("B1: the documented Execute snapshot goes through the QuickDev inspector", t => {
  const { run } = fixture(t);
  const source = fs.readFileSync(new URL("../skills/scd-execute/references/execution-contract.md", import.meta.url), "utf8");
  const example = source.split("## 派工查重与中断分流")[1].split("```json")[1].split("```")[0];
  const result = run(JSON.parse(example));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).coordination, { action: "DEFER", reason: "overlap" });
});

test("B1 P0: a non-directory parent or multiple names for one file cannot establish isolation", t => {
  const { dir, run } = fixture(t);
  const first = path.join(dir, "output");
  const other = path.join(dir, "second");
  fs.writeFileSync(first, "original");
  const action = peer => {
    const coordination = {
      issue: 11, operation: "build", writes: [first],
      peers: [{ issue: 12, operation: "check", writes: [peer] }],
      owners: ["lane-a"], intent: "run", job: "new", effect: "none", monitor: "clear",
    };
    const result = run({ paths: [first, peer], coordination });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).coordination.action;
  };
  assert.equal(action(other), "START");
  assert.equal(action(path.join(first, "nested")), "BLOCKED");
  fs.linkSync(first, other);
  const identity = p => {
    const { dev, ino } = fs.statSync(p, { bigint: true });
    return [dev, ino];
  };
  assert.deepEqual(identity(first), identity(other));
  assert.equal(action(other), "BLOCKED");
  assert.equal(fs.readFileSync(other, "utf8"), "original");
});

function audit(run, input, stage, expected) {
  const result = run(input);
  const report = result.stdout && JSON.parse(result.stdout);
  assert.equal(report?.[stage]?.state, expected, JSON.stringify({ stage, error: result.stderr, report }));
  assert.equal(result.status, 0);
  return report;
}

test("C1 P0: reject fictitious commits, stale receipts, wrong entries and dirty checkouts", t => {
  const { git, run, head, base, repo } = fixture(t);
  git("switch", "-c", "task");
  git("commit", "--allow-empty", "-m", "candidate");
  const acceptance = { base: head, head: git("rev-parse", "HEAD"), expectedEntry: "cli/start", observedEntry: "cli/start" };
  const check = (overrides, expected = "BLOCKED") =>
    audit(run, { base, acceptance: { ...acceptance, ...overrides } }, "acceptance", expected);
  for (const mismatch of [
    { head: "f".repeat(head.length) }, { head }, { head: acceptance.head.slice(0, 10) },
    { base: acceptance.head }, { observedEntry: "cli/demo" }, { observedEntry: undefined },
    { expectedEntry: "unknown", observedEntry: "unknown" },
  ]) check(mismatch);
  check({}, "MATCH");
  fs.writeFileSync(path.join(repo, "local"), "not in the candidate");
  check({});
  fs.unlinkSync(path.join(repo, "local"));
  git("commit", "--allow-empty", "-m", "advance");
  check({});
  git("branch", "-f", "main", acceptance.head);
  check({ head: git("rev-parse", "HEAD") });
});

test("C2 P0: check registration, branch and original disk location even when paths is omitted", t => {
  const { git, tree, run, base } = fixture(t);
  const task = tree("task");
  const history = { ...tree("prior"), scope: "history" };
  git("worktree", "lock", history.path);
  const check = (expected, extra = {}) =>
    audit(run, { base, worktrees: [task, history], cleanup: { branches: [] }, ...extra }, "cleanup", expected);
  check("BLOCKED");
  git("worktree", "remove", task.path);
  check("BLOCKED");
  git("branch", "-d", "task");
  fs.mkdirSync(task.path);
  check("BLOCKED");
  fs.rmdirSync(task.path);
  const result = check("CLEAR");
  assert.equal(result.worktrees.find(w => w.path === history.path).state, "HOLD");
  assert.deepEqual(result.cleanup.history, [history.path]);
  check("BLOCKED", { worktrees: [history] });
  check("BLOCKED", { worktrees: [{ ...task, branch: undefined }] });
  check("BLOCKED", { cleanup: { branches: ["refs/heads/prior"] } });
});

test("C2 P0: no empty clearance, retention by assertion or cleanup before reconciliation", t => {
  const { dir, base, run } = fixture(t);
  const paths = [path.join(dir, "temp")];
  const coordination = { issue: 11, operation: "build", writes: paths, peers: [], owners: ["one"],
    job: "stopped", intent: "finished", monitor: "clear", effect: "applied" };
  const check = (input, expected = "BLOCKED") =>
    audit(run, { base, cleanup: { branches: [] }, ...input }, "cleanup", expected);
  check({});
  check({ cleanup: {} });
  check({ paths, coordination, pids: [process.pid] });
  check({ paths, coordination: { ...coordination, monitor: "running" } });
  check({ paths, coordination: { ...coordination, intent: "paused" } });
  check({ paths, coordination: { ...coordination, effect: "unknown" } });
  check({ paths, coordination: { ...coordination, operation: undefined } });
  check({ paths, coordination: { ...coordination, issue: undefined } });
  check({ paths, coordination: { ...coordination, writes: [] } });
  check({ paths, coordination }, "CLEAR");
  fs.mkdirSync(paths[0]);
  check({ paths, coordination });
  assert.notEqual(run({ paths, cleanup: { retained: true } }).status, 0);
});

test("C3: local agreement never certifies an external installation, deployment or user decision", t => {
  const { base, head, run, git } = fixture(t);
  git("switch", "-c", "task");
  git("commit", "--allow-empty", "-m", "candidate");
  const acceptance = { base: head, head: git("rev-parse", "HEAD"), expectedEntry: "ui", observedEntry: "ui" };
  const result = audit(run, { base, acceptance }, "acceptance", "MATCH");
  assert.deepEqual(result.acceptance, { state: "MATCH", reasons: [] });
  for (const claim of ["installed", "deployed", "userAccepted", "waived"]) {
    assert.notEqual(run({ base, acceptance: { ...acceptance, [claim]: true } }).status, 0);
  }
});

test("C2 P0: an absent worktree needs a verifiable former commit and the primary baseline", t => {
  const { git, run, base, tree, dir } = fixture(t);
  const task = tree("topic");
  git("worktree", "remove", task.path);
  git("branch", "-d", "topic");
  const input = { base, cleanup: { branches: [] }, worktrees: [task] };
  audit(run, { ...input, worktrees: [{ ...task, head: "0".repeat(task.head.length) }] }, "cleanup", "BLOCKED");
  git("branch", "alias");
  audit(run, { ...input, base: "refs/heads/alias" }, "cleanup", "BLOCKED");
  const link = path.join(dir, "alias");
  fs.symlinkSync(dir, link, "junction");
  audit(run, { ...input, paths: [path.join(link, "missing")] }, "cleanup", "BLOCKED");
  audit(run, input, "cleanup", "CLEAR");
});

test("C1/C2: run the documented stage inputs against the actual checkout", t => {
  const { git, run, dir, head } = fixture(t);
  const source = fs.readFileSync(new URL("../skills/scd-quickdev/references/resource-management.md", import.meta.url), "utf8");
  const [candidate, cleanup] = source.split("## 对照验收与回收")[1].split("```json").slice(1)
    .map(section => JSON.parse(section.split("```")[0]));
  git("switch", "-c", "fix/25");
  git("commit", "--allow-empty", "-m", "candidate");
  candidate.acceptance.base = head;
  candidate.acceptance.head = git("rev-parse", "HEAD");
  audit(run, candidate, "acceptance", "MATCH");
  git("switch", "main");
  git("merge", "--ff-only", "fix/25");
  cleanup.paths = [path.join(dir, "tmp-25")];
  audit(run, cleanup, "cleanup", "BLOCKED");
  git("branch", "-d", "fix/25");
  audit(run, cleanup, "cleanup", "CLEAR");
});

test("D1: two distinct deliveries cannot start against the same output", t => {
  const { tree, inspect } = fixture(t);
  const a = tree("build");
  const b = tree("review");
  const paths = [a.path, b.path];
  const dispatch = target => inspect([a, b], { paths, coordination: {
    issue: 11, operation: "build", writes: [a.path], owners: ["one"], intent: "run",
    job: "new", effect: "none", monitor: "clear",
    peers: [{ issue: 12, operation: "review", writes: [target] }],
  } }).coordination;
  assert.deepEqual(dispatch(a.path), { action: "DEFER", reason: "overlap" });
  assert.equal(dispatch(b.path).action, "START");
});

test("D2: an advance after review invalidates the recorded head even if it has been merged", t => {
  const { git, tree, inspect } = fixture(t);
  const task = tree("topic");
  const check = () => inspect([task]).worktrees.find(w => w.path === task.path);
  assert.equal(check().state, "REVIEW");
  git("-C", task.path, "commit", "--allow-empty", "-m", "late change");
  git("merge", "--ff-only", task.branch);
  const after = check();
  assert.notEqual(after.head, task.head);
  assert.equal(after.state, "HOLD");
  assert.ok(after.reasons.includes("head-changed"));
  assert.equal(git("-C", task.path, "rev-parse", "HEAD"), git("rev-parse", task.branch));
});

for (const [label, intent] of [
  ["D3: a child acknowledges cancellation but remains alive", "cancelled"],
  ["D5: the job finishes but its monitor is still polling", "finished"],
]) {
  test(label, async t => {
    const { inspect, repo } = fixture(t);
    const worker = intent === "cancelled" ? `
      process.stdin.on("data", msg => {
        if (msg.toString() === "cancel") process.stdout.write("cancelled");
      });
    ` : `
      const fs = require("node:fs");
      let reported = false;
      const timer = setInterval(() => {
        if (fs.existsSync("job.done") && !reported) {
          process.stdout.write("finished");
          reported = true;
        }
      }, 100);
      process.stdin.on("end", () => clearInterval(timer)).resume();
    `;
    const child = spawn(process.execPath, ["-e", worker], { cwd: repo, stdio: ["pipe", "pipe", "inherit"] });
    const closed = once(child, "close");
    const pids = [child.pid];
    const check = monitor => inspect([], { pids, cleanup: { branches: [] }, coordination: {
      issue: 11, operation: "build", writes: ["build/output"], owners: ["one"], peers: [],
      job: "stopped", effect: "none", intent, monitor,
    } });
    try {
      if (intent === "cancelled") child.stdin.write("cancel");
      else fs.writeFileSync(path.join(repo, "job.done"), "finished");
      const [ack] = await once(child.stdout, "data", { signal: AbortSignal.timeout(10000) });
      assert.equal(ack.toString(), intent);
      const residual = check("clear");
      assert.deepEqual(residual.processes, [{ pid: child.pid, state: "PRESENT" }]);
      assert.equal(residual.coordination.action, "BLOCKED");
      assert.equal(residual.cleanup.state, "BLOCKED");
      assert.ok(residual.cleanup.reasons.includes("process"));
    } finally {
      child.stdin.end();
      assert.deepEqual(await closed, [0, null]);
    }
    if (intent === "finished") {
      const stale = check("running");
      assert.equal(stale.coordination.reason, "monitor");
      assert.equal(stale.cleanup.state, "BLOCKED");
    }
    const final = check("clear");
    assert.deepEqual(final.processes, [{ pid: child.pid, state: "ABSENT" }]);
    assert.equal(final.coordination.action, "STOPPED");
    assert.equal(final.cleanup.state, "CLEAR");
  });
}

test("D4: staged, unsaved, untracked and ignored work survives inspection", t => {
  const { git, tree, inspect } = fixture(t);
  const task = tree("draft");
  const file = path.join(task.path, ".gitignore");
  fs.writeFileSync(file, "private/\nstaged\n");
  git("-C", task.path, "add", ".gitignore");
  fs.appendFileSync(file, "unstaged\n");
  fs.writeFileSync(path.join(task.path, "draft"), "unique");
  fs.writeFileSync(path.join(task.path, "staged"), "ignored");
  const row = inspect([task]).worktrees.find(w => w.path === task.path);
  assert.equal(row.state, "HOLD");
  assert.deepEqual(row.reasons.sort(), ["ignored", "tracked", "untracked"]);
  assert.equal(git("-C", task.path, "show", ":.gitignore"), "private/\nstaged");
  assert.equal(fs.readFileSync(file, "utf8"), "private/\nstaged\nunstaged\n");
  assert.equal(fs.readFileSync(path.join(task.path, "draft"), "utf8"), "unique");
  assert.equal(fs.readFileSync(path.join(task.path, "staged"), "utf8"), "ignored");
});

test("D6: a green self-test and a matching receipt cannot prove the real entry works", t => {
  const { repo, base, head, git, run } = fixture(t);
  git("switch", "-c", "candidate");
  fs.writeFileSync(path.join(repo, "sum.mjs"), "export const sum = (a, b) => a + b;");
  fs.writeFileSync(path.join(repo, "self.mjs"), `
    import assert from "node:assert/strict";
    import { sum } from "./sum.mjs";
    assert.equal(sum(2, 3), 5);
  `);
  const commitEntry = args => {
    fs.writeFileSync(path.join(repo, "cli.mjs"), `
      import { sum } from "./sum.mjs";
      const [a, b] = ${args};
      console.log(sum(a, b));
    `);
    git("add", ".");
    git("commit", "-m", "parse arguments with " + args);
    return git("rev-parse", "HEAD");
  };
  const observe = (candidate, entry) => {
    const output = execFileSync(process.execPath, [entry, "2", "3"], { cwd: repo, encoding: "utf8" }).trim();
    const acceptance = { base: head, head: candidate, expectedEntry: "cli.mjs", observedEntry: entry };
    const report = audit(run, { base, acceptance }, "acceptance", entry === "cli.mjs" ? "MATCH" : "BLOCKED");
    return { receipt: report.acceptance, output };
  };
  const verifySum = candidate => {
    const { output } = observe(candidate, "cli.mjs");
    return { output, verdict: output === "5" ? "PASS" : "FAIL" };
  };
  const broken = commitEntry("process.argv.slice(2)");
  assert.deepEqual(observe(broken, "self.mjs").receipt.reasons, ["entry"]);
  assert.deepEqual(verifySum(broken), { output: "23", verdict: "FAIL" });
  const fixed = commitEntry("process.argv.slice(2).map(Number)");
  assert.notEqual(fixed, broken);
  assert.deepEqual(verifySum(fixed), { output: "5", verdict: "PASS" });
});

test("D7: reclaim the merged task and authorized clean history but preserve unrelated work", t => {
  const { git, tree, inspect } = fixture(t);
  const task = tree("topic");
  const older = { ...tree("prior"), scope: "history" };
  const archived = { ...tree("archived"), scope: "history" };
  const peer = tree("peer");
  for (const w of [older, peer]) fs.writeFileSync(path.join(w.path, "note"), w.branch);
  git("-C", task.path, "commit", "--allow-empty", "-m", "deliver");
  task.head = git("rev-parse", task.branch);
  git("merge", "--ff-only", task.head);
  const check = () => inspect([task, older, archived], { cleanup: { branches: [] } });
  const before = check();
  assert.equal(before.cleanup.state, "BLOCKED");
  for (const w of [archived, task]) {
    assert.equal(before.worktrees.find(row => row.path === w.path).state, "REVIEW");
    assert.equal(git("rev-parse", w.branch), w.head);
    git("worktree", "remove", w.path);
  }
  git("branch", "-d", "archived");
  assert.deepEqual(check().cleanup.reasons, ["branch"]);
  git("branch", "-d", "topic");
  const final = check();
  assert.deepEqual(final.cleanup, { state: "CLEAR", reasons: [], history: [older.path, archived.path] });
  assert.equal(final.worktrees.find(w => w.path === older.path).state, "HOLD");
  assert.equal(final.worktrees.find(w => w.path === peer.path).state, "UNSCOPED");
  const registered = git("worktree", "list", "--porcelain", "-z").split("\0");
  for (const w of [archived, task]) {
    assert.equal(final.worktrees.find(row => row.path === w.path).state, "UNREGISTERED");
    assert.equal(fs.existsSync(w.path), false);
    assert.equal(registered.includes("worktree " + w.path), false);
  }
  assert.equal(git("branch", "--list", "topic", "archived"), "");
  for (const w of [older, peer]) {
    assert.equal(git("rev-parse", w.branch), w.head);
    assert.equal(fs.readFileSync(path.join(w.path, "note"), "utf8"), w.branch);
  }
});
