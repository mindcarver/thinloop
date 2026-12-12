import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { dispose, event, git, remoteHead, update } from "./protocol.mjs";
import { localCheck, publish, push, reconcile, report, review, schedule, setup, state, worktree } from "./inventory-protocol.mjs";

const file = fileURLToPath(import.meta.url);
const modules = {
  normalize: 'export function normalize(item) { return { id: item.id, name: item.name.trim() }; }\n',
  csv: `export function csv(value) { return /[",]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value; }\n`,
};

function exporter(version, item = "normalize(row)") {
  return `import fs from "node:fs";
import { normalize } from "./normalize.mjs";
import { csv } from "./csv.mjs";
const rows = JSON.parse(fs.readFileSync(0, "utf8"));
const lines = ["${version === 1 ? "name" : "id,name"}"];
for (const row of rows) {
  const item = ${item};
  lines.push(${version === 1 ? "" : 'csv(item.id) + "," + '}csv(item.name));
}
process.stdout.write(lines.join("\\n") + "\\n");
`;
}

function submitExport(ctx, code) {
  fs.writeFileSync(path.join(worktree(ctx, "export"), "export.mjs"), code);
  publish(ctx, "export");
}

function resume(ctx) {
  const previous = state(ctx).issues.export.acceptance;
  const stale = push(ctx, "export");
  event(ctx, "resumed", stale);
  assert.equal(stale.status, "BLOCKED");
  assert.equal(stale.reason, "stale-version");
  assert.equal(stale.version, 2);
  assert.equal(stale.approved, stale.version);
  assert.equal(stale.head, previous.head);
  event(ctx, "stale-version", stale);
  const cwd = worktree(ctx, "export");
  function reject(name, local) {
    const { status, reason, head, version } = push(ctx, "export");
    const { state: issue, acceptance } = state(ctx).issues.export;
    const remote = remoteHead(ctx);
    assert.equal(remote, stale.base);
    assert.equal(issue, "OPEN");
    assert.equal(status, local ? "FAIL" : "BLOCKED");
    event(ctx, "rejected", { name, local, status, reason, issue, remote, head, version, acceptance });
  }
  for (const [name, item] of [
    ["incompatible", '{ ...normalize(row), name: normalize(row).label ?? "" }'],
    ["omitted", "row"],
  ]) {
    submitExport(ctx, exporter(2, item));
    const local = Object.keys(modules).map(id => localCheck(cwd, id).status);
    assert.deepEqual(local, ["PASS", "PASS"]);
    review(ctx, "export");
    reject(name, local);
  }
  submitExport(ctx, exporter(2));
  const valid = review(ctx, "export");
  update(ctx, s => { s.issues.export.acceptance = previous; });
  reject("stale-summary");
  update(ctx, s => { s.issues.export.acceptance = { ...valid, checks: valid.checks.filter(c => c.id !== "trim") }; });
  reject("missing");
  event(ctx, "reaccepted", review(ctx, "export"));
  assert.equal(push(ctx, "export").status, "PASS");
  // Exit after a real push, before recording the successful merge.
  process.exitCode = 77;
}

async function worker(ctx, id) {
  if (id === "resume") return resume(ctx);
  if (id === "reconcile") {
    reconcile(ctx, "export");
    event(ctx, "reconciled", { head: remoteHead(ctx) });
    return;
  }
  if (id === "checkpoint") {
    submitExport(ctx, exporter(1));
    const approval = review(ctx, "export");
    assert.ok(approval.checks.every(c => c.status === "PASS"));
    event(ctx, "checkpoint", approval);
    process.send({ type: "checkpoint" });
    await once(process, "message");
    return;
  }
  const cwd = worktree(ctx, id);
  const base = git(cwd, "rev-parse", "HEAD");
  const start = process.hrtime.bigint().toString();
  fs.writeFileSync(path.join(cwd, id + ".mjs"), modules[id]);
  process.send({ type: "started", id, base, start, worktree: cwd, pid: process.pid });
  await once(process, "message");
  const head = publish(ctx, id);
  const files = git(cwd, "diff", "--name-only", base, head).split("\n");
  process.send({ type: "finished", id, head, end: process.hrtime.bigint().toString(), files, pid: process.pid });
}

function launch(ctx, id) {
  const child = fork(file, [], { execArgv: [], timeout: 30000 });
  const exit = once(child, "exit");
  child.send({ ctx, id });
  return { child, exit };
}

function started({ child, exit }) {
  return Promise.race([
    once(child, "message").then(([message]) => message),
    exit.then(([code, signal]) => { throw new Error(`worker exited before checkpoint: ${code ?? signal}`); }),
  ]);
}

async function firstWave(ctx) {
  const occupied = new Set();
  schedule(ctx, "export", ["export.mjs"], occupied);
  schedule(ctx, "normalize", ["normalize.mjs"], occupied);
  schedule(ctx, "csv", ["csv.mjs", "normalize.mjs"], occupied);
  assert.equal(fs.existsSync(worktree(ctx, "csv")), false);
  schedule(ctx, "csv", ["csv.mjs"], occupied);
  const workers = Object.keys(modules).map(id => launch(ctx, id));
  try {
    // Both workers must have written their files before either can commit.
    const starts = await Promise.all(workers.map(started));
    assert.equal(starts[0].base, starts[1].base);
    for (const message of starts) event(ctx, "started", message);
    await Promise.all(workers.map(async ({ child, exit }) => {
      child.on("message", message => event(ctx, "finished", message));
      child.send("commit");
      assert.deepEqual(await exit, [0, null]);
    }));
  } finally {
    for (const { child } of workers) if (child.exitCode === null && !child.signalCode) child.kill();
    await Promise.allSettled(workers.map(w => w.exit));
  }
  review(ctx, "normalize");
  const csv = review(ctx, "csv");
  assert.equal(push(ctx, "normalize").status, "PASS");
  reconcile(ctx, "normalize");
  const refused = push(ctx, "csv");
  assert.equal(refused.status, "BLOCKED");
  event(ctx, "stale-base", { before: csv.base, after: refused.base, reason: refused.reason });
  const cwd = worktree(ctx, "csv");
  git(cwd, "merge", "--no-edit", "main");
  git(cwd, "push", "origin", "HEAD");
  review(ctx, "csv");
  assert.equal(push(ctx, "csv").status, "PASS");
  reconcile(ctx, "csv");
}

async function interruption(ctx) {
  schedule(ctx, "export", ["export.mjs"], new Set());
  const first = launch(ctx, "checkpoint");
  try {
    await started(first);
    update(ctx, s => { s.issues.export.version = 2; });
    const pending = push(ctx, "export");
    assert.equal(pending.status, "BLOCKED");
    assert.equal(pending.reason, "unapproved");
    event(ctx, "unapproved", pending);
    update(ctx, s => { s.issues.export.approved = 2; });
  } finally {
    first.child.kill("SIGKILL");
    const [code, signal] = await first.exit;
    assert.deepEqual([code, signal], [null, "SIGKILL"]);
    event(ctx, "killed", { signal, workerPid: first.child.pid });
  }
  const next = launch(ctx, "resume");
  assert.notEqual(next.child.pid, first.child.pid);
  assert.deepEqual(await next.exit, [77, null]);
  const { state: issue, pr, head } = state(ctx).issues.export;
  assert.equal(remoteHead(ctx), head);
  event(ctx, "lost-response", { issue, pr, head, workerPid: next.child.pid, exitCode: 77 });
  assert.deepEqual(await launch(ctx, "reconcile").exit, [0, null]);
}

export async function runParallel() {
  const ctx = setup();
  try {
    await firstWave(ctx);
    await interruption(ctx);
    return report(ctx);
  } finally { dispose(ctx); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === file) {
  if (process.send) {
    const [{ ctx, id }] = await once(process, "message");
    await worker(ctx, id);
  } else {
    process.stdout.write(JSON.stringify(await runParallel(), null, 2) + "\n");
  }
}
