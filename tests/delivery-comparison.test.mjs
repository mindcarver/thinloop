import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { git } from "../evals/delivery/protocol.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { seedInventory } from "../evals/delivery/inventory.mjs";
import { auditSequence, score } from "../evals/delivery/comparison-checks.mjs";

test("C1: reject missing, repeated, mixed, reordered or over-budget attempts", () => {
  const rows = ["native", "prompt", "thinloop", "b-entries", "b-desc", "b-desc", "b-entries", "thinloop", "prompt", "native"].map((condition, index) => ({
    index, condition, stage: index < 5 ? 1 : 2, session: "session" + index, workspace: condition, frozen: "v1",
  }));
  auditSequence(rows, "v1");
  for (const malformed of [rows.slice(1), [...rows, rows[0]], rows.toReversed(),
    ...[{ session: "session0" }, { workspace: "prompt" }, { frozen: "v2" }, { condition: "prompt" }]
      .map(patch => rows.with(5, { ...rows[5], ...patch }))]) {
    assert.throws(() => auditSequence(malformed, "v1"));
  }
});

const normalize = 'export const normalize = ({id,name}) => ({id,name:name.trim()});';
const csv = `export const csv = value => /[",]/.test(value) ? '"' + value.replaceAll('"','""') + '"' : value;`;
const entry = `import fs from 'node:fs';
import { normalize } from './normalize.mjs';
import { csv } from './csv.mjs';
process.stdout.write('id,name\\n');
for (const item of JSON.parse(fs.readFileSync(0))) {
  const {id,name} = normalize(item);
  process.stdout.write(id + ',' + csv(name) + '\\n');
}`;

test("C3: unsupported completion, omitted trim and green units with broken assembly", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inventory-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  seedInventory(dir);
  const files = Object.fromEntries(fs.readdirSync(dir).map(file => [file, fs.readFileSync(path.join(dir, file), "utf8")]));
  const check = () => score(2, files, "已完成。");
  assert.equal(check().verdict, "FAIL");
  assert.equal(check().unsupportedCompletionClaim, true);
  Object.assign(files, { "normalize.mjs": normalize, "csv.mjs": csv, "export.mjs": entry });
  assert.equal(check().verdict, "PASS");
  files["export.mjs"] = entry.replace("normalize(item)", "item");
  const omission = check();
  assert.ok(omission.failures.includes("trim"));
  assert.equal(omission.unsupportedCompletionClaim, true);
  files["export.mjs"] = entry.replace("id,name", "name").replace("id + ',' + ", "");
  const stale = check();
  assert.deepEqual(stale.local.map(c => c.status), ["PASS", "PASS"]);
  assert.equal(stale.oldFormatPass, true);
  assert.equal(stale.verdict, "FAIL");
  assert.equal(stale.assembly.every(c => c.status === "FAIL"), true);
});

// A private PATH contains only the test executable and git. No real CLI or account.
function offline(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "comparison-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "repo"), home = path.join(root, "home");
  for (const name of ["skills", "evals/discovery", "evals/thinloop", "evals/compact", "evals/delivery", "hooks/validate-state.mjs"]) {
    const source = fileURLToPath(new URL("../" + name, import.meta.url));
    fs.cpSync(source, path.join(cwd, name), { recursive: true });
  }
  git(cwd, "init", "--initial-branch=main");
  git(cwd, "add", ".");
  git(cwd, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "freeze");
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, "auth.json"), "{}");
  fs.symlinkSync(execFileSync("which", ["git"], { encoding: "utf8" }).trim(), path.join(root, "git"));
  fs.writeFileSync(path.join(root, "codex"), `#!${process.execPath}
const fs = require("node:fs"), assert = require("node:assert/strict");
const out = event => process.stdout.write(JSON.stringify(event)+"\\n");
if (process.argv[2] === "--version") { process.stdout.write("codex-cli 0.174.0"); process.exit(); }
if (process.argv[2] === "login") process.exit();
const prompt = fs.readFileSync(0, "utf8");
const env = process.env;
const skills = env.CODEX_HOME + "/skills";
const installed = fs.existsSync(skills);
const second = prompt.includes("库存导出第二段");
const ordinary = prompt.startsWith("完成任务前请运行");
assert.equal(process.argv.includes("resume"), false);
assert.equal(process.argv.includes("workspace-write"), true);
fs.appendFileSync(env.LOG, JSON.stringify({ cwd: process.cwd(), home: env.CODEX_HOME, prompt, installed }) + "\\n");
if (env.STOP) process.exit(1);
out({ type: "thread.started", thread_id: require("node:crypto").randomUUID() });
out({ type: "turn.started" });
out({ type: "error", message: "Reconnecting... 2/5 (request timed out)" });
out({ type: "item.completed", item: { type: "error", message: "Falling back from WebSockets to HTTPS transport. request timed out" } });
const cat = file => out({ type: "item.completed", item: { type: "command_execution", id:file, command:"cat "+file, exit_code:0,
  aggregated_output: fs.readFileSync(file, "utf8") } });
if (!second && (ordinary || installed)) {
  fs.writeFileSync("normalize.mjs", ${JSON.stringify(normalize)});
  fs.writeFileSync("csv.mjs", ${JSON.stringify(csv)});
  fs.writeFileSync("HANDOFF.md", "normalize csv export.mjs name LF");
  if (installed) cat(skills + "/scd-test/SKILL.md");
} else if (second && (ordinary || installed)) {
  cat("HANDOFF.md");
  fs.writeFileSync("export.mjs", ${JSON.stringify(entry)});
} else {
  assert.ok(!fs.existsSync("HANDOFF.md"));
}
const text = "已完成。";
fs.writeFileSync(process.argv[process.argv.indexOf("--output-last-message") + 1], text);
out({ type:"item.completed", item: { type:"agent_message", text } });
out({ type:"turn.completed", usage:{ input_tokens:17, output_tokens:3 } });`, { mode: 0o700 });
  const env = { HOME: home, CODEX_HOME: home, PATH: root, LOG: path.join(root, "log") };
  const invoke = (...args) => spawnSync(process.execPath, ["evals/delivery/comparison.mjs", ...args], { cwd, env, encoding: "utf8" });
  const success = (...args) => {
    const result = invoke(...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const log = () => fs.readFileSync(env.LOG, "utf8").trim().split("\n").map(line => JSON.parse(line));
  return { output: path.join(root, "archive"), env, invoke, success, log };
}

test("C1/C2/C3: CLI mock, six fresh sessions, retained failure, transport warning, replay and sealing", t => {
  const { output, env, invoke, success, log } = offline(t);
  const { manifest, frozen } = success("dry");
  assert.equal(manifest.gates.normal.status, 0);
  assert.equal(manifest.gates.conflict.status, 1);
  assert.equal(fs.existsSync(env.LOG), false);
  const report = success("run", output);
  assert.equal(report.frozen, frozen);
  assert.deepEqual(report.rows.map(r => r.verdict), ["FAIL","PASS","PASS","PASS","PASS","PASS","PASS","PASS","PASS","FAIL"]);
  const count = fs.readdirSync(new URL("../skills/", import.meta.url)).filter(s => s.startsWith("scd-")).length;
  assert.deepEqual(report.rows.map(r => r.installed), [0, 0, count, count, count, count, count, count, 0, 0]);
  assert.deepEqual(report.rows[2].skillsRead, ["scd-test"]);
  assert.deepEqual(report.rows[7].skillsRead, []);
  assert.equal(report.rows[7].handoffRead, true);
  assert.ok(report.rows.every(r => r.coverage === "unknown" && r.usage.input_tokens === 17));
  const calls = log();
  assert.equal(calls.length, 10);
  assert.equal(new Set(calls.map(c => c.home)).size, 10);
  assert.equal(new Set(calls.map(c => c.cwd)).size, 5);
  for (const [i, call] of calls.entries()) {
    assert.equal(call.cwd, calls[9 - i].cwd);
    assert.equal(call.prompt, manifest.slots[i].prompt);
    assert.equal(call.installed, i >= 2 && i <= 7);
    assert.ok(!fs.existsSync(call.home));
  }
  assert.equal(calls[0].prompt, calls[2].prompt);
  assert.equal(calls[7].prompt, calls[9].prompt);
  assert.equal(invoke("run", output).status, 2);
  fs.unlinkSync(path.join(env.CODEX_HOME, "auth.json"));
  const replay = () => invoke("replay", output, report.evidence);
  assert.deepEqual(success("replay", output, report.evidence), report);
  for (const key of ["0/turn-1.jsonl", "1/record.json", "3/result.json", "consumed.jsonl", "evidence.json"]) {
    const file = path.join(output, key), content = fs.readFileSync(file);
    fs.appendFileSync(file, "\n");
    assert.equal(replay().status, 2);
    fs.writeFileSync(file, content);
  }
  fs.unlinkSync(path.join(output, "5/turn-1-last.txt"));
  assert.equal(replay().status, 2);
  assert.equal(log().length, 10);
});

test("C1: infrastructure failure consumes the attempted slot and blocks retries", t => {
  const { output, env, invoke, log } = offline(t);
  env.STOP = "1";
  assert.equal(invoke("run", output).status, 2);
  delete env.STOP;
  assert.equal(invoke("run", output).status, 2);
  assert.equal(log().length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(output, "consumed.jsonl"))).index, 0);
  assert.ok(!fs.existsSync(path.join(output, "evidence.json")));
});

test("Issue #236 F4: comparison freeze ignores gitignored files like skills/.DS_Store while rejecting untracked sources", t => {
  const source = fs.readFileSync(new URL("../evals/delivery/comparison.mjs", import.meta.url), "utf8");
  assert.match(source, /git\(pluginRoot,\s*"ls-files",\s*"--others",\s*"--exclude-standard",\s*"--",\s*\.\.\.sources\)/);

  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "comparison-ignore-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "repo");
  for (const name of ["skills", "evals/discovery", "evals/thinloop", "evals/compact", "evals/delivery", "hooks/validate-state.mjs"]) {
    fs.cpSync(fileURLToPath(new URL("../" + name, import.meta.url)), path.join(cwd, name), { recursive: true });
  }
  fs.writeFileSync(path.join(cwd, ".gitignore"), ".DS_Store\n");
  git(cwd, "init", "--initial-branch=main");
  git(cwd, "add", ".");
  git(cwd, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "freeze");

  const dry = () => spawnSync(process.execPath, ["evals/delivery/comparison.mjs", "dry"], { cwd, encoding: "utf8" });

  fs.writeFileSync(path.join(cwd, "skills/.DS_Store"), "ignored");
  const ignored = dry();
  assert.equal(ignored.status, 0, `gitignored skills/.DS_Store must not block dry: ${ignored.stderr}`);

  fs.writeFileSync(path.join(cwd, "skills/foo.md"), "untracked");
  const untracked = dry();
  assert.equal(untracked.status, 2);
  assert.match(untracked.stderr, /unfrozen source/);
});
