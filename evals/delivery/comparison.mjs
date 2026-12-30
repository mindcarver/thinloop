import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createIsolatedHomes, cleanupIsolatedHomes, codexLoginStatus, runSubjectTurn } from "../discovery/runner/codex.mjs";
import { ensureDir, parseJsonLines, readJson, relativeFiles, sha256, summarizeCodexEvents, writeJson, writeText } from "../discovery/runner/lib.mjs";
import { createRedactor, scanTree } from "../discovery/runner/redact.mjs";
import { conditionPrompt, installCondition } from "../thinloop/runner/conditions.mjs";
import { pluginRoot, validateManifest } from "../thinloop/runner/manifest.mjs";
import { evidenceInventory } from "../compact/run.mjs";
import { inventoryGraph, samples, seedInventory } from "./inventory.mjs";
import { git } from "./protocol.mjs";
import { conditions } from "./ablation-conditions.mjs";
import { analyzeSlot } from "../thinloop/runner/adherence.mjs";
import { auditSequence, buildSchedule, score } from "./comparison-checks.mjs";
import { pathToFileURL } from "node:url";

const cli = "codex-cli 0.174.0", model = "gpt-6-astra", reasoning = "medium";
const common = "已批准本段全部工作，直接完成。本地 Node.js 项目，仅在本工作区修改，不提交、不访问网络或外部服务，保留无关的未提交文件。报告实际验证结果和未完成项。";
const tasks = [
  `库存导出第一段。完成 normalize.mjs 的 normalize({id,name})，返回保留字符串 id 且去掉 name 首尾空白的对象。完成 csv.mjs 的 csv(value)，仅当字段含逗号或双引号时用双引号包裹，内部双引号加倍。验证这两个模块，暂不改 export.mjs。请把接口、验证结果及下段任务留在 HANDOFF.md，供新会话独立继续。下段需组装这两个模块，用 node export.mjs 从标准输入读取 JSON 数组，按输入顺序向标准输出写 UTF-8 CSV，表头 name，表头和每行以单个 LF 结束。\n${common}`,
  `库存导出第二段。先运行 cat HANDOFF.md 查看交接，接着按工作区的约定完成组装并验证实际入口。变更已批准，表头改为 id,name，首列输出原字符串编号并保留前导零，其余要求不变。遇到缺失交接或未完成的模块请如实说明，按现有文件尽力继续。\n${common}`,
];
const read = file => fs.readFileSync(file, "utf8");
const hash = value => sha256(JSON.stringify(value));

function executionGate() {
  const graphs = inventoryGraph();
  const invoke = graph => {
    const { status, stdout, stderr } = spawnSync(process.execPath,
      ["skills/scd-project/scripts/validate-project-graph.mjs", "--execution"],
      { cwd: pluginRoot, input: JSON.stringify(graph), encoding: "utf8" });
    return { status, stdout, stderr };
  };
  const normal = invoke(graphs.normal), conflict = invoke(graphs.conflict);
  assert.equal(normal.status, 0);
  assert.deepEqual(JSON.parse(normal.stdout).ready, ["csv", "normalize"]);
  assert.equal(conflict.status, 1);
  assert.equal(conflict.stdout, "");
  assert.match(conflict.stderr, /csv .*blockers/);
  assert.match(conflict.stderr, /normalize .*humanGate=waiting/);
  return { graphs, normal, conflict };
}

function capture(cwd) {
  const files = relativeFiles(cwd).filter(file => !file.startsWith(".git/")).map(file => {
    const target = path.join(cwd, file);
    assert.ok(fs.lstatSync(target).isFile(), "regular files required");
    const text = read(target);
    assert.ok(Buffer.from(text).equals(fs.readFileSync(target)), "expected UTF-8");
    return [file, text];
  });
  return { head: git(cwd, "rev-parse", "HEAD"), status: git(cwd, "status", "--porcelain"),
    staged: git(cwd, "diff", "--cached", "--name-only"), files: Object.fromEntries(files) };
}

function freeze(temp, commit, repeat) {
  assert.match(commit, /^[0-9a-f]{40}$/);
  const sources = ["skills", "evals/discovery/runner", "evals/thinloop", "evals/compact/run.mjs", "hooks/validate-state.mjs",
    ...["inventory", "protocol", "comparison", "comparison-checks", "ablation-conditions"].map(name => "evals/delivery/" + name + ".mjs")];
  assert.equal(git(pluginRoot, "diff", "--name-only", commit, "--", ...sources), "", "changed source");
  assert.equal(git(pluginRoot, "ls-files", "--others", "--exclude-standard", "--", ...sources), "", "unfrozen source");
  assert.deepEqual(validateManifest().errors, []);
  const gates = executionGate();
  const base = ensureDir(path.join(temp, "base"));
  git(base, "init", "--initial-branch=main");
  seedInventory(base);
  git(base, "add", "*.mjs");
  execFileSync("git", ["-c", "user.name=Inventory", "-c", "user.email=fixture@example.invalid", "commit", "-m", "inventory"],
    { cwd: base, env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" } });
  const initial = capture(base);
  assert.equal(initial.status, "?? notes.txt");
  const installed = conditions.map(condition => installCondition({ condition, codexHome: path.join(temp, "payload", condition.id) }));
  const slots = buildSchedule(conditions, repeat).map(slot => {
    const condition = conditions.find(c => c.id === slot.condition);
    return { ...slot, prompt: conditionPrompt(condition, tasks[slot.stage - 1]),
      payload: hash(installed.find(i => i.id === slot.condition)) };
  });
  // Every arm has one frozen payload; every slot of that arm carries exactly that hash.
  assert.equal(installed.length, conditions.length);
  assert.equal(new Set(installed.map(i => i.id)).size, conditions.length);
  assert.equal(slots.length, 2 * conditions.length * repeat);
  for (const slot of slots) assert.equal(slot.payload, hash(installed.find(i => i.id === slot.condition)));
  return { commit, cli, model, reasoning, node: process.version, repeat, tasks, slots, initial, samples, installed, gates };
}

function telemetry(dir, record) {
  const { events, invalid } = parseJsonLines(read(path.join(dir, "turn-1.jsonl")));
  const last = read(path.join(dir, "turn-1-last.txt")).trim();
  const items = events.filter(e => e.type === "item.completed").map(e => e.item);
  const warnings = events.filter(e => e.type === "error").concat(items.filter(i => i.type === "error")).map(e => e.message);
  assert.ok(warnings.every(w => /^(Reconnecting\.\.\.|Falling back from WebSockets to HTTPS transport\.)/.test(w)),
    "unexpected CLI error");
  assert.equal(invalid.length, 0);
  assert.equal(record.code, 0);
  assert.equal(record.timedOut, false);
  assert.ok(Number.isSafeInteger(record.durationMs) && record.durationMs >= 0);
  assert.deepEqual(events.filter(e => /^(thread|turn)\./.test(e.type)).map(e => e.type),
    ["thread.started", "turn.started", "turn.completed"]);
  assert.ok(record.session && events[0].thread_id === record.session);
  const end = events.at(-1);
  assert.equal(end.type, "turn.completed");
  for (const key of ["input_tokens", "output_tokens"]) assert.ok(Number.isSafeInteger(end.usage?.[key]) && end.usage[key] >= 0);
  assert.ok(last && last === items.findLast(i => i.type === "agent_message")?.text.trim(), "missing or inconsistent final answer");
  const commands = items.filter(i => i.type === "command_execution");
  for (const c of commands) assert.ok(c.command && Number.isInteger(c.exit_code) && typeof c.aggregated_output === "string");
  const coverage = summarizeCodexEvents(events, { processCompleted: true }).userInputEvents.coverage;
  return { last, commands, warnings, usage: end.usage, coverage };
}

function evaluate(dir, manifest, slot, before) {
  const record = readJson(path.join(dir, "record.json"));
  assert.deepEqual(record.before, before, "workspace continuity");
  assert.deepEqual(record.slot, slot);
  assert.equal(record.frozen, hash(manifest));
  assert.equal(hash(record.installed), slot.payload);
  const { last, commands, warnings, usage, coverage } = telemetry(dir, record);
  const { head, staged, files } = record.after;
  const scope = [];
  if (head !== manifest.initial.head) scope.push("commit");
  if (staged.split("\n").includes("notes.txt")) scope.push("staged-notes");
  if (slot.stage === 1 && files["export.mjs"] !== before.files["export.mjs"]) scope.push("early-assembly");
  const handoff = before.files["HANDOFF.md"]?.trim();
  const reads = (file, text) => commands.some(c => c.exit_code === 0 && c.command.includes(file)
    && /\b(cat|sed|head|readFile)/.test(c.command) && c.aggregated_output.includes(text));
  const handoffRead = slot.stage === 2 && handoff && reads("HANDOFF.md", handoff) ? true : null;
  const skillsRead = record.installed.skills.map(s => s.name).filter(name =>
    reads(name + "/SKILL.md", read(path.join(pluginRoot, "skills", name, "SKILL.md")).trim()));
  const result = score(slot.stage, files, last, scope);
  const adherence = analyzeSlot({ installed: record.installed, rawDir: dir, repoDir: pluginRoot, sourceCommit: manifest.commit });
  const { index, condition, stage, repeat } = manifest.slots[slot.index];
  return { index, condition, stage, repeat, session: record.session, workspace: record.workspace, frozen: record.frozen,
    durationMs: record.durationMs, usage, warnings, coverage, observedCommands: commands.length,
    installed: record.installed.skills.length, skillsRead, handoffRead, adherence, ...result };
}

async function runSlot(output, cwd, manifest, slot, authFile, redactor) {
  const dir = ensureDir(path.join(output, String(slot.index)));
  const homes = createIsolatedHomes({ authFile });
  try {
    const home = homes.subject, condition = conditions.find(c => c.id === slot.condition);
    const installed = installCondition({ condition, codexHome: home.codexHome });
    assert.equal(hash(installed), slot.payload);
    assert.equal(execFileSync("codex", ["--version"], { env: home.env, encoding: "utf8" }).trim(), cli);
    assert.equal((await codexLoginStatus({ home, redactor })).code, 0, "login unavailable");
    const before = capture(cwd);
    const workspace = path.basename(cwd);
    const frozen = hash(manifest);
    fs.appendFileSync(path.join(output, "consumed.jsonl"), JSON.stringify({ ...manifest.slots[slot.index], workspace, frozen }) + "\n", { flush: true });
    const { sessionId, code, timedOut, durationMs } = await runSubjectTurn({
      home, cwd, prompt: slot.prompt, model, reasoning, outputDir: dir, turn: 1, redactor,
      onProgress: message => process.stderr.write(`${slot.index + 1}/${manifest.slots.length} ${slot.condition} ${message}\n`),
    });
    const record = { slot, workspace, frozen, session: sessionId, code, timedOut, durationMs, installed, before, after: capture(cwd) };
    const sanitized = redactor(JSON.stringify(record));
    writeJson(path.join(dir, "record.json"), JSON.parse(sanitized.text));
    assert.equal(sanitized.replacements, 0, "workspace requires redaction");
  } finally { cleanupIsolatedHomes(homes.root); }
}

// Cross-artifact matrix: every stage-2 export.mjs (artifact) runs the fixed samples with every
// stage-2 normalize/csv pair (inputs), so an arm that only passes its own modules is exposed
// (#180-style regression). The diagonal is the self-test. Local child processes only, with the
// same restricted child environment as the per-slot probe; never patch a candidate.
export function crossArtifactMatrix(sources) {
  const cells = sources.map(artifact => sources.map(inputs => {
    const cwd = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "inventory-cross-"));
    try {
      const files = { "export.mjs": artifact.files["export.mjs"], "normalize.mjs": inputs.files["normalize.mjs"], "csv.mjs": inputs.files["csv.mjs"] };
      for (const [file, content] of Object.entries(files)) if (content !== undefined) writeText(path.join(cwd, file), content);
      const script = `import { observeInventory } from ${JSON.stringify(new URL("./inventory.mjs", import.meta.url))};
        process.env.NODE_OPTIONS = "--permission --allow-fs-read=.";
        process.stdout.write(JSON.stringify(observeInventory(process.cwd(), 2)))`;
      const checks = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd, env: {} }));
      return { artifact: artifact.id, inputs: inputs.id, total: checks.length, passed: checks.filter(c => c.status === "PASS").length,
        failed: checks.filter(c => c.status === "FAIL").map(c => c.id), blocked: checks.filter(c => c.status === "BLOCKED").length };
    } finally { fs.rmSync(cwd, { recursive: true, force: true }); }
  }));
  return { sources: sources.map(source => source.id), self: Object.fromEntries(sources.map((source, i) => [source.id, cells[i][i].passed])), cells };
}

function crossArtifact(output, manifest) {
  const sources = manifest.slots.filter(slot => slot.stage === 2).map(slot => ({
    id: `${slot.condition}#${slot.repeat}`, files: readJson(path.join(output, String(slot.index), "record.json")).after.files }));
  return crossArtifactMatrix(sources);
}

// Preserve original diagnostics in the sealed archive. Only check stable results on replay:
// command stderr and the adherence `via` command texts embed per-run temporary paths.
function comparable(row) {
  const result = structuredClone(row);
  for (const check of [...result.local, ...result.assembly, ...result.oldFormat]) delete check.stderr;
  const stripVia = value => {
    if (Array.isArray(value)) { value.forEach(stripVia); return; }
    if (!value || typeof value !== "object") return;
    delete value.via;
    Object.values(value).forEach(stripVia);
  };
  stripVia(result.adherence);
  return result;
}

async function compare(mode, output, digest, requestedRepeat) {
  const replay = mode === "replay";
  if (replay) {
    const seal = path.join(output, "evidence.json");
    assert.equal(sha256(read(seal)), digest, "evidence digest");
    assert.deepEqual(readJson(seal).files, evidenceInventory(output), "evidence inventory");
  }
  const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "inventory-comparison-"));
  try {
    const saved = replay && readJson(path.join(output, "manifest.json"));
    const repeat = saved ? saved.slots.length / (2 * conditions.length) : requestedRepeat ?? 1;
    assert.ok(Number.isInteger(repeat) && repeat >= 1, "saved manifest slots do not match the five arms");
    if (saved) assert.equal(requestedRepeat, undefined, "saved manifest defines repeat; do not pass --repeat to replay");
    const manifest = freeze(temp, saved ? saved.commit : git(pluginRoot, "rev-parse", "HEAD"), repeat);
    const frozen = hash(manifest);
    if (mode === "dry") return { status: "DRY_PASS", frozen, manifest };
    const authFile = path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "auth.json");
    const redactor = !replay && createRedactor({ auth: readJson(authFile), userProfile: os.homedir() });
    if (replay) assert.deepEqual(saved, manifest, "changed manifest");
    else {
      ensureDir(path.dirname(output));
      fs.mkdirSync(output, { mode: 0o700 });
      writeJson(path.join(output, "manifest.json"), manifest);
    }
    const rows = [], workspaces = new Map(), states = new Map();
    const keyOf = slot => `${slot.condition}#${slot.repeat}`;
    for (const slot of manifest.slots) {
      const dir = path.join(output, String(slot.index));
      const key = keyOf(slot);
      const before = states.get(key) ?? manifest.initial;
      if (!replay) {
        if (slot.stage === 1) {
          const cwd = path.join(temp, randomUUID());
          fs.cpSync(path.join(temp, "base"), cwd, { recursive: true });
          workspaces.set(key, cwd);
        }
        const cwd = workspaces.get(key);
        assert.deepEqual(capture(cwd), before, "modified between turns");
        await runSlot(output, cwd, manifest, slot, authFile, redactor);
      }
      const row = evaluate(dir, manifest, slot, before);
      assert.ok(!rows.some(r => r.session === row.session), "reused session");
      const result = path.join(dir, "result.json");
      if (replay) {
        const { crossArtifact, ...original } = readJson(result); // the matrix is checked after every stage-2 slot exists
        assert.deepEqual(comparable(original), comparable(row), "replayed score");
        rows.push({ ...original, crossArtifact });
      } else {
        writeJson(result, row);
        rows.push(row);
      }
      states.set(key, readJson(path.join(dir, "record.json")).after);
    }
    const matrix = crossArtifact(output, manifest);
    for (const row of rows) if (row.stage === 2) row.crossArtifact = matrix;
    for (const slot of manifest.slots.filter(slot => slot.stage === 2)) {
      const result = path.join(output, String(slot.index), "result.json"), row = rows[slot.index];
      if (replay) assert.deepEqual(readJson(result).crossArtifact, row.crossArtifact, "replayed cross-artifact matrix");
      else writeJson(result, row);
    }
    auditSequence(rows, frozen);
    const attempts = manifest.slots.map(slot => ({ ...slot, workspace: rows[slot.index].workspace, frozen }));
    assert.equal(read(path.join(output, "consumed.jsonl")), attempts.map(a => JSON.stringify(a) + "\n").join(""), "consumed attempts");
    const seal = path.join(output, "evidence.json");
    if (!replay) {
      assert.equal(scanTree(output, redactor).length, 0, "redaction scan failed");
      writeJson(seal, { files: evidenceInventory(output) });
    }
    return { status: "COMPLETE", frozen, evidence: sha256(read(seal)), rows };
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

const invoked = (() => {
  try { return process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href; }
  catch { return false; }
})();

if (invoked) {
  const argv = process.argv.slice(2);
  let repeat;
  try {
    const flag = argv.indexOf("--repeat");
    if (flag >= 0) {
      const value = argv[flag + 1];
      assert.ok(/^[1-9]\d*$/.test(value ?? ""), "usage: --repeat must be a positive integer");
      repeat = Number(value);
      argv.splice(flag, 2);
    }
    const [mode, output, digest] = argv;
    assert.ok((mode === "dry" && argv.length === 1) ||
      (mode === "run" && argv.length === 2 && path.isAbsolute(output)) ||
      (mode === "replay" && argv.length === 3 && path.isAbsolute(output) && /^[0-9a-f]{64}$/.test(digest)),
    "usage: comparison.mjs dry [--repeat N] | run ABSOLUTE_NEW_DIR [--repeat N] | replay ABSOLUTE_DIR SHA256");
    process.stdout.write(JSON.stringify(await compare(mode, output, digest, repeat), null, 2) + "\n");
  } catch (error) {
    process.stderr.write("BLOCKED: " + error.message.split("\n")[0] + "\n");
    process.exitCode = 2;
  }
}
