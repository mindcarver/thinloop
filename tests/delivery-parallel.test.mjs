import assert from "node:assert/strict";
import test from "node:test";
import { runParallel } from "../evals/delivery/parallel.mjs";

const result = await runParallel();
const all = type => result.events.filter(e => e.type === type);
const first = type => all(type)[0];

test("B1: concurrent Git worktrees, isolated writes, dependencies and stale sibling", () => {
  const starts = all("started"), ends = all("finished");
  assert.equal(starts.length, 2);
  assert.equal(ends.length, 2);
  assert.ok(Math.max(...starts.map(e => e.sequence)) < Math.min(...ends.map(e => e.sequence)), "workers ran serially");
  assert.notEqual(starts[0].pid, starts[1].pid);
  assert.notEqual(starts[0].worktree, starts[1].worktree);
  assert.equal(starts[0].base, starts[1].base);
  for (const start of starts) {
    const end = ends.find(e => e.pid === start.pid);
    assert.equal(end.id, start.id);
    assert.ok(ends.every(other => BigInt(other.end) > BigInt(start.start)));
    assert.notEqual(end.head, start.base);
    assert.deepEqual(end.files, [start.id + ".mjs"]);
  }
  assert.deepEqual(first("dependency-deferred").ready, ["csv", "normalize"]);
  assert.deepEqual(first("write-deferred").overlap, ["normalize.mjs"]);
  const stale = first("stale-base");
  assert.equal(stale.reason, "stale-base");
  assert.equal(stale.before, starts[0].base);
  assert.equal(stale.after, result.issues.normalize.head);
  assert.notEqual(stale.before, stale.after);
  assert.equal(result.issues.csv.acceptance.base, stale.after);
  assert.equal(result.issues.export.acceptance.base, result.issues.csv.head);
  assert.equal(result.unrelated, "unfinished notes\n");
});

test("B2: fresh PID reloads approval and actual Git facts, reconciles lost response once", () => {
  assert.equal(first("unapproved").status, "BLOCKED");
  const checkpoint = first("checkpoint"), resumed = first("resumed");
  assert.equal(first("killed").workerPid, checkpoint.pid);
  assert.equal(first("killed").signal, "SIGKILL");
  assert.notEqual(checkpoint.pid, resumed.pid);
  assert.equal(checkpoint.version, 1);
  assert.equal(resumed.version, 2);
  assert.equal(resumed.head, checkpoint.head);
  assert.equal(first("stale-version").status, "BLOCKED");
  assert.ok(first("stale-version").sequence < first("reaccepted").sequence);
  assert.notEqual(first("reaccepted").head, checkpoint.head);
  assert.equal(first("lost-response").issue, "OPEN");
  assert.equal(first("lost-response").pr, "OPEN");
  assert.notEqual(first("reconciled").pid, resumed.pid);
  assert.equal(first("reconciled").head, result.remote);
  assert.deepEqual(result.remoteHistory, [result.issues.normalize.head, result.issues.csv.head, result.issues.export.head]);
});

test("B3: direct CSV checks override local greens, incomplete evidence and obsolete summaries", () => {
  const faults = all("rejected");
  assert.deepEqual(faults.map(e => [e.name, e.status]), [
    ["incompatible", "FAIL"], ["omitted", "FAIL"], ["stale-summary", "BLOCKED"], ["missing", "BLOCKED"],
  ]);
  assert.deepEqual(faults[0].local, ["PASS", "PASS"]);
  assert.ok(faults[0].acceptance.checks.some(c => c.status === "FAIL" && c.exitCode === 0));
  assert.equal(faults[2].reason, "stale-head");
  assert.equal(faults[2].acceptance.version, 1);
  assert.notEqual(faults[2].acceptance.head, faults[2].head);
  assert.equal(faults[3].reason, "missing-trim");
  assert.ok(faults[1].acceptance.checks.find(c => c.id === "trim" && c.status === "FAIL"));
  for (const fault of faults) {
    assert.equal(fault.remote, result.issues.csv.head);
    assert.equal(fault.issue, "OPEN");
  }
  assert.equal(result.status, "PASS");
  assert.equal(result.remote, result.issues.export.head);
  const { checks, version } = result.issues.export.acceptance;
  assert.equal(version, 2);
  assert.deepEqual(checks.map(c => c.id), ["order", "trim", "comma", "quote", "leading-zero"]);
  assert.ok(checks.every(c => c.status === "PASS" && c.exitCode === 0));
  assert.equal(checks.at(-1).stdout, 'id,name\n007,"红,茶"\n002,"A""B"\n');
  for (const [id, issue] of Object.entries(result.issues)) {
    assert.equal(issue.state, "CLOSED");
    assert.equal(issue.pr, "MERGED");
    assert.deepEqual(result.events.filter(e => e.id === id && ["observed", "cleaned", "closed"].includes(e.type))
      .map(e => e.type), ["observed", "cleaned", "closed"]);
  }
});
