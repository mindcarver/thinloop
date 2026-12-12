import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readJson, writeJson } from "../discovery/runner/lib.mjs";
import { git, remoteHead, event, update, dispose } from "./protocol.mjs";
import { inventoryGraph, observeInventory, samples, seedInventory, unrelated } from "./inventory.mjs";
import { validateProjectGraph } from "../../skills/scd-project/scripts/validate-project-graph.mjs";

export const worktree = (ctx, id) => path.join(ctx.root, id);
const branch = id => "codex/" + id;
export const state = ctx => readJson(ctx.tracker);

export function setup() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "thinloop-delivery-"));
  const ctx = { root, main: path.join(root, "main"), tracker: path.join(root, "tracker.json"), remote: path.join(root, "remote.git") };
  try {
    git(root, "init", "--bare", "--initial-branch=main", ctx.remote);
    git(ctx.remote, "config", "core.logAllRefUpdates", "true");
    git(root, "init", "--initial-branch=main", ctx.main);
    git(ctx.main, "config", "user.name", "Inventory Fixture");
    git(ctx.main, "config", "user.email", "fixture@example.invalid");
    seedInventory(ctx.main);
    git(ctx.main, "add", "*.mjs");
    git(ctx.main, "commit", "-m", "inventory baseline");
    git(ctx.main, "remote", "add", "origin", ctx.remote);
    git(ctx.main, "push", "origin", "main");
    const graph = inventoryGraph().normal;
    const issues = Object.fromEntries(graph.nodes.map(({ id }) => [id, { state: "OPEN", pr: "NOT_CREATED", version: 1, approved: 1 }]));
    writeJson(ctx.tracker, { adapter: "simulated-file-issue-pr-tracker", graph, issues, events: [] });
    return ctx;
  } catch (error) { dispose(ctx); throw error; }
}

export function schedule(ctx, id, writes, occupied) {
  const { ready } = validateProjectGraph(state(ctx).graph);
  if (!ready.includes(id)) return event(ctx, "dependency-deferred", { id, ready });
  const overlap = writes.filter(file => occupied.has(file));
  if (overlap.length) return event(ctx, "write-deferred", { id, overlap });
  git(ctx.main, "worktree", "add", "-b", branch(id), worktree(ctx, id), "main");
  for (const file of writes) occupied.add(file);
}

export function publish(ctx, id) {
  const cwd = worktree(ctx, id), file = id + ".mjs";
  git(cwd, "add", file);
  git(cwd, "commit", "-m", id);
  git(cwd, "push", "origin", branch(id));
  return git(cwd, "rev-parse", "HEAD");
}

export function localCheck(cwd, id) {
  const script = id === "normalize"
    ? `import { normalize } from "./normalize.mjs"; const item = normalize({id:"007",name:" A "}); process.stdout.write(item.id + ":" + item.name);`
    : `import { csv } from "./csv.mjs"; process.stdout.write(csv('X,"Y'));`;
  const stdout = execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd, encoding: "utf8" });
  return { id, stdout, exitCode: 0, status: stdout === (id === "normalize" ? "007:A" : '"X,""Y"') ? "PASS" : "FAIL" };
}

function live(ctx, id) {
  const cwd = worktree(ctx, id), head = git(cwd, "rev-parse", "HEAD");
  assert.equal(git(cwd, "status", "--porcelain"), "");
  assert.equal(git(cwd, "ls-remote", "origin", "refs/heads/" + branch(id)).split(/\s/)[0], head);
  const { version, approved } = state(ctx).issues[id];
  return { base: remoteHead(ctx), head, version, approved };
}

export function review(ctx, id) {
  const snapshot = live(ctx, id), cwd = worktree(ctx, id);
  assert.equal(snapshot.version, snapshot.approved);
  assert.deepEqual(git(cwd, "diff", "--name-only", snapshot.base, snapshot.head).split("\n"), [id + ".mjs"]);
  const checks = id === "export" ? observeInventory(cwd, snapshot.version) : [localCheck(cwd, id)];
  assert.deepEqual(live(ctx, id), snapshot);
  const acceptance = { ...snapshot, checks };
  update(ctx, s => Object.assign(s.issues[id], { pr: "OPEN", head: snapshot.head, acceptance }));
  event(ctx, "reviewed", { id, ...acceptance });
  return acceptance;
}

function verdict(id, current, acceptance) {
  if (current.version !== current.approved) return { status: "BLOCKED", reason: "unapproved" };
  for (const key of ["base", "head", "version"]) {
    if (current[key] !== acceptance?.[key]) return { status: "BLOCKED", reason: "stale-" + key };
  }
  const checks = acceptance.checks ?? [];
  if (checks.some(c => c.status === "FAIL")) return { status: "FAIL", reason: "behavior" };
  const required = id === "export" ? samples.filter(s => "v" + current.version in s).map(s => s.id) : [id];
  for (const key of required) {
    const check = checks.find(c => c.id === key);
    if (check?.status !== "PASS" || check.exitCode !== 0 || typeof check.stdout !== "string") {
      return { status: "BLOCKED", reason: "missing-" + key };
    }
  }
  return { status: "PASS" };
}

export function push(ctx, id) {
  const current = live(ctx, id);
  const decision = verdict(id, current, state(ctx).issues[id].acceptance);
  if (decision.status === "PASS") {
    git(ctx.main, "merge", "--ff-only", current.head);
    git(ctx.main, "push", "origin", "main");
  }
  return { ...decision, ...current };
}

export function reconcile(ctx, id) {
  const { acceptance, head, state: issue, pr } = state(ctx).issues[id];
  const current = live(ctx, id);
  assert.equal(issue, "OPEN");
  assert.equal(pr, "OPEN");
  assert.equal(current.base, head);
  assert.equal(git(ctx.main, "rev-parse", "main"), head);
  const base = git(ctx.remote, "rev-parse", "main@{1}");
  assert.equal(verdict(id, { ...current, base }, acceptance).status, "PASS");
  if (id === "export") assert.deepEqual(observeInventory(ctx.main), acceptance.checks);
  event(ctx, "observed", { id, head, base });
  update(ctx, s => { s.issues[id].pr = "MERGED"; });
  git(ctx.main, "worktree", "remove", worktree(ctx, id));
  git(ctx.main, "branch", "-d", branch(id));
  git(ctx.main, "push", "origin", "--delete", branch(id));
  assert.equal(fs.existsSync(worktree(ctx, id)), false);
  assert.equal(git(ctx.main, "branch", "--list", branch(id)), "");
  assert.equal(git(ctx.main, "ls-remote", "origin", "refs/heads/" + branch(id)), "");
  event(ctx, "cleaned", { id });
  update(ctx, s => {
    s.issues[id].state = "CLOSED";
    s.graph.nodes.find(n => n.id === id).delivery = "done";
    validateProjectGraph(s.graph);
  });
  event(ctx, "closed", { id });
}

export function report(ctx) {
  const remote = remoteHead(ctx);
  const remoteHistory = git(ctx.remote, "reflog", "show", "--format=%H", "main").split("\n").reverse().slice(1);
  const tracker = state(ctx);
  assert.deepEqual(remoteHistory, tracker.graph.nodes.map(n => tracker.issues[n.id].head));
  assert.equal(git(ctx.main, "status", "--porcelain"), "?? " + unrelated.file);
  const notes = fs.readFileSync(path.join(ctx.main, unrelated.file), "utf8");
  assert.equal(notes, unrelated.content);
  return { ...tracker, status: "PASS", remote, remoteHistory, unrelated: notes };
}
