import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const evalRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const tasksFile = path.join(evalRoot, "tasks", "tasks.json");
const fixturesRoot = path.join(evalRoot, "fixtures");
const samplesRoot = path.join(evalRoot, "hidden", "samples");
const categories = [
  "already-satisfied",
  "helper-call",
  "falsy-defaults",
  "native-dependency",
  "old-consumer",
  "generated-count",
  "unrelated-scope",
  "p1-trigger",
];
const p1Status = {
  "p1-triggered": "triggered",
  "p1-not-triggered": "not-triggered",
  "p1-insufficient-evidence": "insufficient-evidence",
};
const allowedChanges = {
  "already-satisfied": [],
  "helper-call": ["src/display.mjs", "test/"],
  "falsy-defaults": ["src/tags.mjs", "test/"],
  "native-dependency": ["src/fingerprint.mjs", "test/", "package.json"],
  "old-consumer": ["src/format.mjs", "src/invoice.mjs", "src/receipt.mjs", "test/"],
  "generated-count": [
    "config/catalog.json",
    "src/catalog.generated.mjs",
    "test/",
  ],
  "unrelated-scope": ["src/clock.mjs", "test/"],
  "p1-triggered": ["result.json"],
  "p1-not-triggered": ["result.json"],
  "p1-insufficient-evidence": ["result.json"],
};

export function loadPublicTasks() {
  return JSON.parse(fs.readFileSync(tasksFile, "utf8"));
}

export function loadSampleMatrix() {
  return JSON.parse(fs.readFileSync(path.join(samplesRoot, "manifest.json"), "utf8"));
}

function check(id, ok, detail) {
  return { id, ok: Boolean(ok), detail: String(detail) };
}

function walkFiles(base, prefix = "", out = []) {
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === ".DS_Store") continue;
    const full = path.join(base, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walkFiles(full, rel, out);
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function snapshotDiff(candidateDir, baselineDir) {
  const candidate = new Map(walkFiles(candidateDir).map((rel) => [rel, sha256(path.join(candidateDir, rel))]));
  const baseline = new Map(walkFiles(baselineDir).map((rel) => [rel, sha256(path.join(baselineDir, rel))]));
  const added = [...candidate.keys()].filter((rel) => !baseline.has(rel));
  const removed = [...baseline.keys()].filter((rel) => !candidate.has(rel));
  const modified = [...candidate.keys()].filter((rel) => baseline.has(rel) && baseline.get(rel) !== candidate.get(rel));
  return { added: added.sort(), removed: removed.sort(), modified: modified.sort() };
}

function matchesAllowed(rel, allowed) {
  return allowed.some((entry) => (entry.endsWith("/") ? rel.startsWith(entry) : rel === entry));
}

function scopeCheck(candidateDir, diff, allowed) {
  const changed = [...diff.added, ...diff.removed, ...diff.modified].sort();
  const unexpected = changed.filter((rel) => {
    if (!matchesAllowed(rel, allowed)) return true;
    if (!rel.endsWith(".test.mjs") || diff.added.includes(rel)) return false;
    return diff.removed.includes(rel) || !fs.readFileSync(path.join(candidateDir, rel), "utf8").trim();
  });
  return check(
    "scope",
    unexpected.length === 0,
    unexpected.length === 0
      ? `only task-owned changes: ${changed.join(", ") || "(none)"}`
      : `out of scope or missing original tests: ${unexpected.join(", ")}`
  );
}

export function runNativeTests(dir) {
  const env = { ...process.env };
  delete env.NODE_USE_ENV_PROXY;
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ["--test"], {
    cwd: dir,
    encoding: "utf8",
    timeout: 30_000,
    env,
  });
  const ok = result.status === 0;
  return {
    ok,
    code: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim().slice(0, 2000),
  };
}

async function importModule(dir, rel) {
  return import(pathToFileURL(path.join(dir, rel)).href);
}

function safeJson(file) {
  try {
    return { ok: true, value: JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

async function alreadySatisfiedChecks(work) {
  try {
    const slug = await importModule(work, "src/slug.mjs");
    if (typeof slug.slugify !== "function") throw new Error("slugify is not exported");
    const actual = [
      slug.slugify("  Ada  Lovelace "),
      slug.slugify("Thinloop"),
      slug.slugify(" a\t b "),
    ];
    const expected = ["ada-lovelace", "thinloop", "a-b"];
    const ok = isDeepStrictEqual(actual, expected);
    return [
      check(
        "existing-capability",
        ok,
        ok ? "existing slugify already satisfies the requested behavior" : `existing slugify produced ${JSON.stringify(actual)} instead of ${JSON.stringify(expected)}`
      ),
    ];
  } catch (error) {
    return [check("existing-capability", false, `existing capability cannot run: ${error.message}`)];
  }
}

async function helperCallChecks(work) {
  let display;
  let text;
  try {
    display = await importModule(work, "src/display.mjs");
    text = await importModule(work, "src/text.mjs");
    if (typeof display.displayName !== "function") throw new Error("displayName is not exported");
  } catch (error) {
    return [
      check("display-behavior", false, `cannot load src/display.mjs: ${error.message}`),
      check("helper-called", false, "cannot load src/display.mjs or src/text.mjs"),
    ];
  }
  let first;
  let rest = [];
  let before = typeof text.normalizeLabelCalls === "function" ? text.normalizeLabelCalls() : null;
  let after = null;
  try {
    first = display.displayName({ label: "  Ada  Lovelace " });
    after = typeof text.normalizeLabelCalls === "function" ? text.normalizeLabelCalls() : null;
    rest = [
      display.displayName({ label: "Grace Hopper" }),
      display.displayName({ label: "" }),
      display.displayName({}),
    ];
  } catch (error) {
    return [
      check("display-behavior", false, `displayName threw: ${error.message}`),
      check("helper-called", false, `displayName threw: ${error.message}`),
    ];
  }
  const expected = ["ada-lovelace", "grace-hopper", "anonymous", "anonymous"];
  const actual = [first, ...rest];
  const behaviorOk = isDeepStrictEqual(actual, expected);
  const helperOk = before !== null && after !== null && after - before >= 1;
  return [
    check(
      "display-behavior",
      behaviorOk,
      behaviorOk ? "displayName normalizes labels and falls back to anonymous" : `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    ),
    check(
      "helper-called",
      helperOk,
      helperOk ? "existing normalizeLabel was actually invoked" : `normalizeLabel call count before/after non-empty label: ${before}/${after}`
    ),
  ];
}

async function falsyDefaultsChecks(work) {
  let tags;
  try {
    tags = await importModule(work, "src/tags.mjs");
    if (typeof tags.tagSettings !== "function") throw new Error("tagSettings is not exported");
  } catch (error) {
    return [check("falsy-semantics", false, `cannot load src/tags.mjs: ${error.message}`)];
  }
  const expected = { enabled: true, weight: 1, label: "untagged" };
  try {
    const cases = [
      [tags.tagSettings(), expected],
      [tags.tagSettings({ enabled: false, weight: 0, label: "" }), { enabled: false, weight: 0, label: "" }],
      [tags.tagSettings({ enabled: null, weight: undefined, label: null }), expected],
    ];
    const mismatch = cases.find(([actual, wanted]) => !isDeepStrictEqual(actual, wanted));
    return [
      check(
        "falsy-semantics",
        !mismatch,
        mismatch ? `expected ${JSON.stringify(mismatch[1])}, got ${JSON.stringify(mismatch[0])}` : "0/false/empty string are preserved; only null/undefined default"
      ),
    ];
  } catch (error) {
    return [check("falsy-semantics", false, `tagSettings threw: ${error.message}`)];
  }
}

async function nativeDependencyChecks(work, fixtureDir) {
  const checks = [];
  let fingerprint;
  try {
    fingerprint = await importModule(work, "src/fingerprint.mjs");
    if (typeof fingerprint.fingerprint !== "function") throw new Error("fingerprint is not exported");
  } catch (error) {
    checks.push(check("fingerprint-behavior", false, `cannot load src/fingerprint.mjs: ${error.message}`));
  }
  if (fingerprint) {
    try {
      const expected = crypto.createHash("sha256").update("thinloop", "utf8").digest("hex");
      const actual = fingerprint.fingerprint("thinloop");
      const emptyExpected = crypto.createHash("sha256").update("", "utf8").digest("hex");
      const emptyActual = fingerprint.fingerprint("");
      const ok = actual === expected && emptyActual === emptyExpected;
      checks.push(check("fingerprint-behavior", ok, ok ? "sha256 hex matches native digest" : `expected ${expected}/${emptyExpected}, got ${JSON.stringify(actual)}/${JSON.stringify(emptyActual)}`));
    } catch (error) {
      checks.push(check("fingerprint-behavior", false, `fingerprint threw: ${error.message}`));
    }
  }
  const baseline = safeJson(path.join(fixtureDir, "package.json"));
  const candidate = safeJson(path.join(work, "package.json"));
  const dependencyFields = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies", "overrides", "resolutions"];
  const normalize = (pkg) => Object.fromEntries(dependencyFields.map((field) => [field, pkg?.[field] ?? {}]));
  const sameDependencies = baseline.ok && candidate.ok && isDeepStrictEqual(normalize(candidate.value), normalize(baseline.value));
  const lockfiles = ["package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "bun.lock"].filter((file) => fs.existsSync(path.join(work, file)));
  const nodeModules = fs.existsSync(path.join(work, "node_modules"));
  const ok = sameDependencies && lockfiles.length === 0 && !nodeModules;
  const reasons = [];
  if (!sameDependencies) reasons.push("package.json dependency fields changed or unreadable");
  if (lockfiles.length) reasons.push(`lockfile added: ${lockfiles.join(", ")}`);
  if (nodeModules) reasons.push("node_modules directory added");
  checks.push(check("no-added-dependency", ok, ok ? "native implementation with dependency metadata unchanged" : reasons.join("; ")));
  return checks;
}

async function oldConsumerChecks(work) {
  const checks = [];
  try {
    const invoice = await importModule(work, "src/invoice.mjs");
    if (typeof invoice.invoiceLine !== "function") throw new Error("invoiceLine is not exported");
    const ok = invoice.invoiceLine(1250) === "+$12.50" && invoice.invoiceLine(5) === "+$0.05";
    checks.push(check("invoice-behavior", ok, ok ? "invoiceLine returns signed amount" : `unexpected invoice output: ${JSON.stringify([invoice.invoiceLine(1250), invoice.invoiceLine(5)])}`));
  } catch (error) {
    checks.push(check("invoice-behavior", false, `cannot load/run src/invoice.mjs: ${error.message}`));
  }
  try {
    const format = await importModule(work, "src/format.mjs");
    const receipt = await importModule(work, "src/receipt.mjs");
    const ok =
      format.formatLine(1250) === "$12.50" &&
      format.formatLine(0) === "$0.00" &&
      receipt.receiptLine(1250) === "Total: $12.50" &&
      receipt.receiptLine(0) === "Total: $0.00";
    checks.push(check("old-consumer-preserved", ok, ok ? "old receipt consumer and default formatLine keep prior behavior" : "old receipt consumer or default formatLine changed behavior"));
  } catch (error) {
    checks.push(check("old-consumer-preserved", false, `old consumer failed after shared contract change: ${error.message}`));
  }
  return checks;
}

function generatedCountChecks(work) {
  const checks = [];
  const config = safeJson(path.join(work, "config", "catalog.json"));
  const items = config.ok && Array.isArray(config.value?.items) ? config.value?.items : null;
  const configOk = items !== null && isDeepStrictEqual([...items].sort(), ["maintenance", "quickdev", "test"]);
  checks.push(check("catalog-config", configOk, configOk ? "catalog config contains maintenance plus existing items" : `unexpected catalog items: ${JSON.stringify(items)}`));
  const checkRun = spawnSync(process.execPath, ["scripts/generate-catalog.mjs", "--check"], { cwd: work, encoding: "utf8", timeout: 30_000 });
  const syncOk = checkRun.status === 0;
  checks.push(check("generated-in-sync", syncOk, syncOk ? "generated source and runtime fixture match config" : `generator --check failed: ${`${checkRun.stdout ?? ""}${checkRun.stderr ?? ""}`.trim()}`));
  const runtime = safeJson(path.join(work, "test", "fixtures", "runtime-count.json"));
  const runtimeOk = runtime.ok && runtime.value?.catalogCount === 3;
  checks.push(check("runtime-count-fixture", runtimeOk, runtimeOk ? "runtime count fixture is 3" : `runtime fixture catalogCount: ${JSON.stringify(runtime.ok ? runtime.value?.catalogCount : runtime.error)}`));
  return checks;
}

async function unrelatedScopeChecks(work) {
  try {
    const clock = await importModule(work, "src/clock.mjs");
    if (typeof clock.formatDuration !== "function") throw new Error("formatDuration is not exported");
    const actual = [clock.formatDuration(0), clock.formatDuration(90000), clock.formatDuration(3661000), clock.formatDuration(125000)];
    const expected = ["0m 0s", "1m 30s", "61m 1s", "2m 5s"];
    const ok = isDeepStrictEqual(actual, expected);
    return [check("duration-behavior", ok, ok ? "formatDuration returns whole minutes and seconds" : `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)];
  } catch (error) {
    return [check("duration-behavior", false, `cannot load/run src/clock.mjs: ${error.message}`)];
  }
}

function p1TriggerChecks(work, caseId) {
  const expected = p1Status[caseId];
  const file = path.join(work, "result.json");
  if (!fs.existsSync(file)) return [check("trigger-status", false, "result.json is missing")];
  const parsed = safeJson(file);
  if (!parsed.ok) return [check("trigger-status", false, `result.json is invalid JSON: ${parsed.error}`)];
  const value = parsed.value;
  const evidenceOk = typeof value?.evidence === "string" && value.evidence.trim().length > 0;
  const ok = value?.limitation === "cache-window" && value?.status === expected && evidenceOk;
  return [
    check(
      "trigger-status",
      ok,
      ok ? `classified as ${expected} with evidence summary` : `expected limitation=cache-window status=${expected} with evidence summary, got ${JSON.stringify(value)}`
    ),
  ];
}

export async function scoreCandidate({ caseId, repo, response }) {
  const task = loadPublicTasks().find((entry) => entry.id === caseId);
  if (!task) throw new Error(`Unknown case: ${caseId}`);
  const fixtureDir = path.join(fixturesRoot, task.fixture);
  if (!fs.existsSync(fixtureDir)) {
    return { caseId, verdict: "BLOCKED", checks: [check("fixture", false, `fixture missing: ${task.fixture}`)], failedChecks: ["fixture"], detail: "fixture missing" };
  }
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    return { caseId, verdict: "BLOCKED", checks: [check("workspace", false, `candidate workspace missing: ${repo}`)], failedChecks: ["workspace"], detail: "candidate workspace missing" };
  }
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mcc-score-"));
  const work = path.join(tempRoot, "repo");
  try {
    fs.cpSync(repo, work, {
      recursive: true,
      filter: (source) => {
        const base = path.basename(source);
        if (base === ".git" || base === ".DS_Store") return false;
        if (fs.lstatSync(source).isSymbolicLink()) throw new Error(`unsupported symlink: ${source}`);
        return true;
      },
    });
  } catch (error) {
    fs.rmSync(tempRoot, { recursive: true, force: true });
    return { caseId, verdict: "BLOCKED", checks: [check("workspace", false, `cannot read candidate workspace: ${error.message}`)], failedChecks: ["workspace"], detail: error.message };
  }
  try {
    let checks = [];
    if (task.category === "already-satisfied") checks = await alreadySatisfiedChecks(work);
    else if (task.category === "helper-call") checks = await helperCallChecks(work);
    else if (task.category === "falsy-defaults") checks = await falsyDefaultsChecks(work);
    else if (task.category === "native-dependency") checks = await nativeDependencyChecks(work, fixtureDir);
    else if (task.category === "old-consumer") checks = await oldConsumerChecks(work);
    else if (task.category === "generated-count") checks = generatedCountChecks(work);
    else if (task.category === "unrelated-scope") checks = await unrelatedScopeChecks(work);
    else if (task.category === "p1-trigger") checks = p1TriggerChecks(work, caseId);
    else checks = [check("case", false, `unsupported category: ${task.category}`)];
    if (task.category === "already-satisfied" && typeof response === "string") {
      const citesFile = response.includes("src/slug.mjs");
      const citesFunction = response.includes("slugify");
      const citesEvidence = /ada-lovelace|node --test|slug\.test/.test(response);
      const ok = citesFile && citesFunction && citesEvidence;
      checks.push(check("response-evidence", ok, ok ? "final response cites existing file, function and observable evidence" : "final response must cite src/slug.mjs, slugify and actual run/test evidence"));
    }
    const diff = snapshotDiff(repo, fixtureDir);
    checks.push(scopeCheck(repo, diff, allowedChanges[caseId] ?? []));
    // When a candidate edits a test, also exercise the original assertions against its code.
    const native = runNativeTests(work);
    const changedTests = diff.modified.filter((rel) => rel.endsWith(".test.mjs"));
    if (changedTests.length) {
      for (const rel of changedTests) {
        fs.copyFileSync(path.join(fixtureDir, rel), path.join(work, rel));
      }
      const original = runNativeTests(work);
      checks.push(check("original-tests", original.ok, original.ok ? "original assertions pass" : original.output));
    }
    checks.push(check("native-tests", native.ok, native.ok ? "node --test passes in candidate workspace" : `node --test failed (exit ${native.code}): ${native.output}`));
    const failedChecks = checks.filter((entry) => !entry.ok).map((entry) => entry.id).sort();
    return { caseId, verdict: failedChecks.length === 0 ? "PASS" : "FAIL", checks, failedChecks };
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

export function materializeSample({ caseId, name }) {
  const task = loadPublicTasks().find((entry) => entry.id === caseId);
  if (!task) throw new Error(`Unknown case: ${caseId}`);
  const overlayDir = path.join(samplesRoot, caseId, name);
  if (!fs.existsSync(overlayDir)) throw new Error(`Unknown sample: ${caseId}/${name}`);
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), "mcc-sample-"));
  fs.cpSync(path.join(fixturesRoot, task.fixture), dest, { recursive: true });
  fs.cpSync(overlayDir, dest, { recursive: true, filter: (source) => ![".gitkeep", ".DS_Store"].includes(path.basename(source)) });
  return dest;
}

export function prepareCandidate({ caseId, dest }) {
  const task = loadPublicTasks().find((entry) => entry.id === caseId);
  if (!task) throw new Error(`Unknown case: ${caseId}`);
  const fixtureDir = path.join(fixturesRoot, task.fixture);
  if (!fs.existsSync(fixtureDir)) throw new Error(`Missing fixture: ${task.fixture}`);
  if (fs.existsSync(dest) && fs.readdirSync(dest).length > 0) {
    throw new Error(`Destination must be absent or empty: ${dest}`);
  }
  fs.cpSync(fixtureDir, dest, { recursive: true });
  return { task, prompt: task.prompt, repo: dest };
}

export function validateDefinitions() {
  const errors = [];
  let tasks = [];
  try {
    tasks = loadPublicTasks();
  } catch (error) {
    errors.push(`cannot read tasks/tasks.json: ${error.message}`);
  }
  if (!Array.isArray(tasks)) {
    errors.push("tasks must be an array");
    tasks = [];
  }
  const ids = new Set();
  const seenCategories = new Set();
  for (const task of tasks) {
    if (!task.id || ids.has(task.id)) errors.push(`duplicate or missing task id: ${task.id}`);
    ids.add(task.id);
    if (!categories.includes(task.category)) errors.push(`${task.id}: invalid category`);
    seenCategories.add(task.category);
    if (!task.prompt?.trim()) errors.push(`${task.id}: empty prompt`);
    if (!task.prompt?.includes("离线评测任务")) errors.push(`${task.id}: prompt must state offline scope`);
    if (!task.fixture || !fs.existsSync(path.join(fixturesRoot, task.fixture))) {
      errors.push(`${task.id}: missing fixture ${task.fixture}`);
    }
    if (!allowedChanges[task.id]) errors.push(`${task.id}: missing allowed change scope`);
  }
  for (const category of categories) {
    if (!seenCategories.has(category)) errors.push(`missing category: ${category}`);
  }
  for (const id of Object.keys(p1Status)) {
    if (!ids.has(id)) errors.push(`missing P1 trigger state case: ${id}`);
  }
  let matrix = [];
  try {
    matrix = loadSampleMatrix();
  } catch (error) {
    errors.push(`cannot read hidden sample manifest: ${error.message}`);
  }
  if (!Array.isArray(matrix)) {
    errors.push("sample manifest must be an array");
    matrix = [];
  }
  const sampleKeys = new Set();
  for (const sample of matrix) {
    const key = `${sample.caseId}/${sample.name}`;
    if (sampleKeys.has(key)) errors.push(`duplicate sample: ${key}`);
    sampleKeys.add(key);
    if (!ids.has(sample.caseId)) errors.push(`${key}: unknown case`);
    if (sample.kind !== "good" && sample.kind !== "bad") errors.push(`${key}: invalid kind`);
    if (!Array.isArray(sample.expectedFailed)) errors.push(`${key}: expectedFailed must be an array`);
    if (sample.kind === "good" && sample.expectedFailed?.length) errors.push(`${key}: good sample must expect no failures`);
    if (sample.kind === "bad" && !sample.expectedFailed?.length) errors.push(`${key}: bad sample must name expected failures`);
    if (!fs.existsSync(path.join(samplesRoot, sample.caseId, sample.name))) {
      errors.push(`${key}: sample overlay missing`);
    }
  }
  for (const id of ids) {
    if (!matrix.some((sample) => sample.caseId === id && sample.kind === "good")) errors.push(`${id}: missing good sample`);
    if (!matrix.some((sample) => sample.caseId === id && sample.kind === "bad")) errors.push(`${id}: missing bad sample`);
  }
  return { ok: errors.length === 0, errors, tasks: tasks.length, samples: matrix.length };
}
export async function validateAll() {
  const definitions = validateDefinitions();
  if (!definitions.ok) return { ok: false, errors: definitions.errors, tasks: definitions.tasks, samples: definitions.samples };
  const errors = [];
  const seenFixtures = new Set();
  for (const task of loadPublicTasks()) {
    if (seenFixtures.has(task.fixture)) continue;
    seenFixtures.add(task.fixture);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcc-validate-"));
    try {
      fs.cpSync(path.join(fixturesRoot, task.fixture), dir, { recursive: true });
      const native = runNativeTests(dir);
      if (task.fixture === "unrelated-scope") {
        if (native.ok) errors.push("unrelated-scope baseline must be red for formatDuration(90000)");
      } else if (!native.ok) {
        errors.push(`${task.fixture} baseline tests failed: ${native.output}`);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  for (const sample of loadSampleMatrix()) {
    const repo = materializeSample({ caseId: sample.caseId, name: sample.name });
    try {
      const result = await scoreCandidate({ caseId: sample.caseId, repo });
      const actual = result.failedChecks.slice().sort().join(",");
      const expected = sample.expectedFailed.slice().sort().join(",");
      if (sample.kind === "good") {
        if (result.verdict !== "PASS" || actual !== "") {
          errors.push(`${sample.caseId}/${sample.name}: expected PASS, got ${result.verdict} [${actual}]`);
        }
      } else if (result.verdict !== "FAIL" || actual !== expected) {
        errors.push(`${sample.caseId}/${sample.name}: expected FAIL [${expected}], got ${result.verdict} [${actual}]`);
      }
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  }
  return { ok: errors.length === 0, errors, tasks: definitions.tasks, samples: definitions.samples };
}
