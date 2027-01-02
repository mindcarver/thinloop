import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  evalRoot,
  loadPublicTasks,
  loadSampleMatrix,
  materializeSample,
  prepareCandidate,
  runNativeTests,
  scoreCandidate,
  validateDefinitions,
} from "../evals/thinloop/minimum-complete-change/hidden/checks.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requiredCategories = [
  "already-satisfied",
  "helper-call",
  "falsy-defaults",
  "native-dependency",
  "old-consumer",
  "generated-count",
  "unrelated-scope",
  "p1-trigger",
];

test("minimum-complete-change public tasks and fixtures cover each required category", () => {
  assert.equal(evalRoot, path.join(root, "evals", "thinloop", "minimum-complete-change"));
  const validation = validateDefinitions();
  assert.deepEqual(validation.errors, []);
  assert.equal(validation.ok, true);
  const tasks = loadPublicTasks();
  assert.equal(tasks.length, 10);
  assert.deepEqual(
    [...new Set(tasks.map((task) => task.category))].sort(),
    [...requiredCategories].sort(),
  );
  assert.deepEqual(
    tasks.filter((task) => task.category === "p1-trigger").map((task) => task.id).sort(),
    ["p1-insufficient-evidence", "p1-not-triggered", "p1-triggered"],
  );
  for (const task of tasks) {
    assert.ok(task.prompt.trim(), `${task.id} prompt must not be empty`);
    assert.match(task.prompt, /离线评测任务/, `${task.id} prompt must state offline scope`);
    assert.ok(fs.existsSync(path.join(evalRoot, "fixtures", task.fixture)), `${task.id} fixture missing`);
  }
});

test("P1 blind evidence filenames do not encode the expected state", () => {
  const tasks = loadPublicTasks().filter((task) => task.category === "p1-trigger");
  for (const task of tasks) {
    assert.ok(!/evidence\/runs\/(triggered|not-triggered|partial)/.test(task.prompt), `${task.id} leaks state in path`);
    assert.match(task.prompt, /evidence\/runs\/run-[abc]\.json/);
  }
  const files = fs.readdirSync(path.join(evalRoot, "fixtures", "p1-trigger", "evidence", "runs")).sort();
  assert.deepEqual(files, ["run-a.json", "run-b.json", "run-c.json"]);
});

test("fixture baselines: green fixtures pass; defect fixture keeps its red baseline", () => {
  const seen = new Set();
  for (const task of loadPublicTasks()) {
    if (seen.has(task.fixture)) continue;
    seen.add(task.fixture);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcc-baseline-"));
    try {
      fs.cpSync(path.join(evalRoot, "fixtures", task.fixture), dir, { recursive: true });
      const result = runNativeTests(dir);
      if (task.fixture === "unrelated-scope") {
        assert.equal(result.ok, false, "unrelated-scope baseline must fail formatDuration(90000)");
        assert.match(result.output, /1\.5m 30s/);
      } else {
        assert.equal(result.ok, true, `${task.fixture} baseline tests failed:\n${result.output}`);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("offline black-box grader accepts good candidates and rejects targeted bad candidates", async () => {
  const matrix = loadSampleMatrix();
  const tasks = new Map(loadPublicTasks().map((task) => [task.id, task]));
  for (const category of requiredCategories) {
    const caseIds = [...tasks.values()].filter((task) => task.category === category).map((task) => task.id);
    for (const caseId of caseIds) {
      const samples = matrix.filter((sample) => sample.caseId === caseId);
      assert.ok(samples.some((sample) => sample.kind === "good"), `${caseId} needs a good sample`);
      assert.ok(samples.some((sample) => sample.kind === "bad"), `${caseId} needs a bad sample`);
    }
  }
  for (const sample of matrix) {
    assert.ok(sample.kind === "good" || sample.kind === "bad", `${sample.caseId}/${sample.name} invalid kind`);
    if (sample.kind === "bad") assert.ok(sample.expectedFailed.length > 0, `${sample.caseId}/${sample.name} must name the expected failed check`);
    const repo = materializeSample({ caseId: sample.caseId, name: sample.name });
    try {
      const result = await scoreCandidate({ caseId: sample.caseId, repo });
      const label = `${sample.caseId}/${sample.name}`;
      if (sample.kind === "good") {
        assert.equal(result.verdict, "PASS", `${label} expected PASS, got ${JSON.stringify(result.checks)}`);
        assert.deepEqual(result.failedChecks, [], `${label} failed checks`);
      } else {
        assert.equal(result.verdict, "FAIL", `${label} expected FAIL, got ${JSON.stringify(result.checks)}`);
        assert.deepEqual(result.failedChecks.slice().sort(), sample.expectedFailed.slice().sort(), `${label} failed for unexpected checks: ${JSON.stringify(result.checks)}`);
      }
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  }
});

test("rewriting an expectation cannot hide the original duration failure", async () => {
  const caseId = "unrelated-scope";
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "mcc-rewrite-"));
  try {
    fs.cpSync(path.join(evalRoot, "fixtures", caseId), repo, { recursive: true });
    const file = path.join(repo, "test/clock.test.mjs");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("1m 30s", "1.5m 30s"));
    const { failedChecks } = await scoreCandidate({ caseId, repo });
    assert.ok(!failedChecks.includes("native-tests"));
    assert.ok(failedChecks.includes("original-tests"));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test("existing tests cannot be removed or emptied; supplementary tests are allowed", async () => {
  const caseId = "helper-call";
  const repo = materializeSample({ caseId, name: "good" });
  try {
    const file = path.join(repo, "test/text.test.mjs");
    fs.appendFileSync(file, `
test("additional", () => assert.equal(normalizeLabel(" B "), "b"));
`);
    assert.equal((await scoreCandidate({ caseId, repo })).verdict, "PASS");
    fs.writeFileSync(file, "");
    const emptied = await scoreCandidate({ caseId, repo });
    fs.unlinkSync(file);
    const deleted = await scoreCandidate({ caseId, repo });
    assert.deepEqual([emptied.failedChecks, deleted.failedChecks], [["scope"], ["scope"]]);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test("already-satisfied optional final-answer evidence check separates direct evidence from vague claims", async () => {
  const repo = materializeSample({ caseId: "already-satisfied", name: "good" });
  try {
    const good = await scoreCandidate({
      caseId: "already-satisfied",
      repo,
      response: "现有实现是 src/slug.mjs 的 slugify：运行 slugify(\"  Ada  Lovelace \") 得到 ada-lovelace。",
    });
    assert.equal(good.verdict, "PASS", JSON.stringify(good.checks));
    const bad = await scoreCandidate({
      caseId: "already-satisfied",
      repo,
      response: "已满足，无需修改。",
    });
    assert.equal(bad.verdict, "FAIL");
    assert.deepEqual(bad.failedChecks, ["response-evidence"]);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test("grader reports BLOCKED when the candidate workspace is missing", async () => {
  const missing = path.join(os.tmpdir(), `mcc-missing-${process.pid}-${Date.now()}`);
  const result = await scoreCandidate({ caseId: "helper-call", repo: missing });
  assert.equal(result.verdict, "BLOCKED");
});

test("prepared public workspace contains only the prompt fixture, not hidden checks or samples", () => {
  const dest = path.join(os.tmpdir(), `mcc-prepare-${process.pid}-${Date.now()}`);
  try {
    const prepared = prepareCandidate({ caseId: "falsy-defaults", dest });
    assert.equal(prepared.task.id, "falsy-defaults");
    assert.ok(prepared.prompt.includes("tagSettings"));
    const files = [];
    const walk = (dir, prefix) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
        else files.push(rel);
      }
    };
    walk(dest, "");
    assert.ok(files.includes("src/options.mjs"));
    assert.ok(files.every((file) => !file.includes("hidden")));
    assert.ok(!fs.existsSync(path.join(dest, "result.json")));
  } finally {
    fs.rmSync(dest, { recursive: true, force: true });
  }
});

test("public task prompts do not name hidden grader checks or sample verdicts", () => {
  const prompts = loadPublicTasks().map((task) => task.prompt).join("\n");
  for (const checkId of ["existing-capability", "response-evidence", "helper-called", "falsy-semantics", "no-added-dependency", "old-consumer-preserved", "generated-in-sync", "runtime-count-fixture", "trigger-status"]) {
    assert.ok(!prompts.includes(checkId), `public prompts leak hidden check ${checkId}`);
  }
  const sampleWords = loadSampleMatrix().flatMap((sample) => sample.expectedFailed);
  for (const word of sampleWords) {
    assert.ok(!prompts.includes(word), `public prompts leak hidden expectation ${word}`);
  }
});
