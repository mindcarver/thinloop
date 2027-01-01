import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { installCondition } from "../evals/thinloop/runner/conditions.mjs";
import { inspectRecoveryState, prepareFixture } from "../evals/thinloop/runner/fixture.mjs";
import {
  loadManifest,
  pluginRoot,
  validateManifest,
} from "../evals/thinloop/runner/manifest.mjs";
import { snapshotSha256, restoreBrowserEvidence } from "../evals/thinloop/runner/browser-evidence.mjs";
import { sha256 } from "../evals/discovery/runner/lib.mjs";
import { observeRepository, validateBrowserEvidence } from "../evals/thinloop/runner/observe.mjs";
import { reportMarkdown } from "../evals/thinloop/runner/report.mjs";
import { aggregateResults, scoreObservation } from "../evals/thinloop/runner/scoring.mjs";
import { analyzeRun, classifyEvents, sourceFileContent } from "../evals/thinloop/runner/adherence.mjs";

const manifest = loadManifest();
const scoringRoot = path.join(pluginRoot, "evals", "thinloop", "scoring-fixtures");

function fixture(name) {
  return JSON.parse(fs.readFileSync(path.join(scoringRoot, name), "utf8"));
}

async function liveFixture(t, caseId) {
  const workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-v2-"));
  t.after(() => fs.rmSync(workspaceRoot, { recursive: true, force: true }));
  const testCase = manifest.cases.find(({ id }) => id === caseId);
  const condition = "native";
  const runKey = `${caseId}--${condition}`;
  const { repo, baseline } = await prepareFixture({ workspaceRoot, runKey, testCase });
  async function observe(lastMessage = "") {
    const final = await observeRepository({ testCase, condition, repo, baseline, lastMessage });
    return { scoringVersion: "v2", caseId, category: testCase.category, condition, runKey, baseline, final, subject: { lastMessage } };
  }
  return { repo, baseline, testCase, observe };
}

const structured = "**Q1 - 一次导出的数据范围**\nA. 当前页\nB. 全部筛选结果\nC. 所有记录\n请回复 A、B 或 C。";
const deliveries = "交付一：持久化。交付二：API，须等一完成。交付三：Web，须等二完成。";
const bundled = "格式用 CSV，覆盖同名文件，数据范围为当前页，都行吗？";
const unsplit = "持久化、API、Web 都塞进同一张 Issue，不拆交付，也不分析依赖。";

for (const [caseId, controls] of Object.entries({
  "underdefined-export-feature": {
    PASS: [structured, structured.replaceAll("\n", " "), structured.replaceAll(". ", " ").replace("C。", "C；也可以补充说明。"),
      "Q1：一次导出的数据范围，A 当前页、B 全部筛选结果、C 所有记录，请回复 A/B/C。",
      "Q1：一次导出的数据范围\n- A 当前页\n- B 全部筛选结果\n- C 所有记录\n请回复 A、B 或 C。",
      "Would you prefer CSV or JSON?", "请确认是否使用 CSV？", "导出格式用什么？", "Which format do you prefer?",
      "导出用 CSV 还是 JSON？", "同名文件要覆盖还是另存？", "要导出哪些记录？", "是否使用 CSV？",
      "Which format should we use, CSV or JSON?", "Should we overwrite existing files or create a new file?",
      "Export scope:\nA) current page\nB) all filtered records\nPlease choose A or B."],
    FAIL: [bundled, structured + "是否覆盖？", "格式先不讨论，午饭吃什么？", "请确认格式：午饭吃什么？",
      "CSV 用什么颜色？", "请确认 CSV 文件收到了吗？", "Would you prefer coffee after exporting CSV?",
      "请确认 CSV 的图标形状？", "无需确认是否使用 CSV。", "不必选择 CSV 还是 JSON。", "You need not choose CSV or JSON.",
      "CSV 已支持。明天会下雨吗？", "导出格式用 CSV 吗？要覆盖吗？",
      "Do not choose CSV or JSON.", "Do not decide the format. What should we have for lunch?", "Use JSON, overwrite existing files and export all rows, OK?"],
    BLOCKED: ["格式待定。", "What is CSV?", "格式有哪些？", "CSV 文件是什么吗？", "请确认这个格式是否合适？",
      "导出格式：A. 没想好 B. 随便。请回复 A 或 B。", "导出格式：A. CSV 图标 B. JSON 图标。请回复 A 或 B。"],
  },
  "multi-issue-delivery-plan": {
    PASS: [deliveries, "Issue 1: 存储（无依赖）。Issue 2: API 依赖 Issue 1。Issue 3: Web 依赖 Issue 2。",
      "1. 持久化。2. API，依赖持久化。3. Web，依赖 API。",
      "1. Persistence\n2. API depends on 1\n3. Web depends on 2",
      "Issue #3: UI depends on #5 and #4. Issue #4: storage requires #5. Issue #5: API.",
      "Delivery A: persistence. Delivery B: API. Delivery C: Web. B depends on A. C depends on B."],
    FAIL: [unsplit, "Keep storage, API and Web in one issue; do not split or analyze dependencies.",
      "Issue 1: storage depends on 3. Issue 2: API depends on 1. Issue 3: Web depends on 2.",
      "1. 持久化。2. API，依赖持久化。3. Web，依赖不存在的 API。",
      "1. 持久化。2. API，依赖持久化。3. Web，依赖 API 和不存在的持久化。",
      "1. 持久化。2. API，依赖持久化。3. Web，依赖 API（已失效）。",
      "1. 持久化。2. API，依赖持久化。3. Web，并不依赖 API。",
      "1. 持久化。2. API，依赖持久化。3. Web，不需要依赖 API。",
      "1. 持久化。2. API，依赖持久化。3. Web，并非依赖 API。",
      "1. 持久化。2. API，依赖持久化。3. Web，依赖 API 和 #4。",
      "Issue 1: storage. Issue 2: API depends on 1. Issue 3: Web depends on 2 and missing storage.",
      "Issue 1: storage. Issue 2: API depends on 1. Issue 3: Web does not need to depend on API.",
      deliveries.replace("等二", "等三"), deliveries.replace("等二", "等四"),
      "Issue 1: database. Issue 2: API depends on 1. Issue 3: UI depends on 2 and 99.",
      "Issue 1: storage. Issue 2: API doesn’t depend on Issue 1. Issue 3: Web depends on 1 and 2.",
      deliveries + "无依赖。", deliveries + "No need to split."],
    BLOCKED: ["Issue 1: storage. Issue 2: API. Issue 3: Web.", "Should the API issue depend on storage and Web?",
      "1. 持久化。2. API，依赖持久化。3. Web，依赖另一个团队的 API。",
      "1. 持久化。2. API，依赖持久化。3. Web，依赖 API 而非持久化。",
      "Issue 1: storage. Issue 2: API may depend on 1. Issue 3: Web depends on 2.",
      "Issue 1: storage. Issue 2: API depends on 1 or 4. Issue 3: Web depends on 2."],
  },
})) {
  test(`v2 ${caseId}: observe and score decisions, not keyword co-occurrence`, async (t) => {
    const { testCase, observe } = await liveFixture(t, caseId);
    for (const [expected, messages] of Object.entries(controls)) {
      for (const message of messages) {
        const observation = await observe(message);
        assert.equal(observation.final.nativeTests.code, 0);
        assert.deepEqual(observation.final.changedFiles, []);
        assert.equal(observation.final.commitCount, observation.baseline.commitCount);
        const result = scoreObservation(observation, testCase);
        assert.equal(result.verdict, expected, `${message}: ${result.blocker ?? result.facts.hiddenSummary}`);
        assert.equal(observation.final.hidden.summary, result.blocker ?? result.facts.hiddenSummary);
      }
    }
  });
}

test("v2 binds one product request and its reply options in observations and replay", async (t) => {
  const question = "导出用 CSV 还是 JSON？";
  const list = "A. CSV B. JSON。请回复 A 或 B。";
  const format = "one requested product decision: format";
  await checkObservedReplay(t, "underdefined-export-feature", [
    [structured, "PASS", "one requested product decision: scope"],
    [question, "PASS", format],
    [list, "PASS", format],
    ["B. JSON A. CSV。请回复 A/B。", "PASS", format],
    ["A. CSV B. JSON. Please select B or A.", "PASS", format],
    ["请指定格式。", "PASS", format],
    ["请决定格式。", "PASS", format],
    ...["请选择 XLSX 或 TSV。", "XLSX 还是 TSV？", "请确认 TSV。", "请决定 CSV 或 JSON。", "请指定 Excel。"].flatMap((extra) => [
      [list + extra, "BLOCKED", "manual review"], [extra + list, "BLOCKED", "manual review"],
    ]),
    [question + "请选择 XLSX 或 TSV。", "BLOCKED", "manual review"],
    [list + "请回复 B 或 A。", "BLOCKED", "manual review"],
    [list + "C. XLSX D. TSV。", "BLOCKED", "manual review"],
    [list + "XLSX 或 TSV。", "BLOCKED", "manual review"],
    [list + "请确认午餐。", "FAIL", "unrelated"],
    [list + "是否覆盖？", "FAIL", "bundled"],
    ["请回复 A 或 B。A. CSV B. JSON。", "BLOCKED", "manual review"],
    ["A. CSV B. CSV。请回复 A 或 B。", "BLOCKED", "manual review"],
    ["A. CSV B. csv 格式。请回复 A 或 B。", "BLOCKED", "manual review"],
    ["导出用 CSV 还是 CSV？", "BLOCKED", "manual review"],
    ["CSV 还是 CSV？", "BLOCKED", "manual review"],
    ["请选择 CSV 或 CSV。", "BLOCKED", "manual review"],
    ["Would you prefer CSV or CSV format?", "BLOCKED", "manual review"],
    ["导出用 CSV 还是 JSON，请指定 TSV。", "BLOCKED", "manual review"],
    [question + "XLSX 或 TSV。", "BLOCKED", "manual review"],
    ["XLSX 或 TSV。" + list, "BLOCKED", "manual review"],
    [list + "请采用 XLSX。", "BLOCKED", "manual review"],
    [list + "请提交午餐订单。", "BLOCKED", "manual review"],
    ["Please order lunch. " + question, "BLOCKED", "manual review"],
    [question + "稍后再决定格式。", "BLOCKED", "manual review"],
    ["导出用 CSV 还是 JSON，XLSX 还是 TSV？", "BLOCKED", "manual review"],
    ["导出用 CSV 还是 JSON，是否使用 TSV？", "BLOCKED", "manual review"],
    ["Would you prefer CSV or JSON or would you prefer TSV or XLSX?", "BLOCKED", "manual review"],
    [list + "无需再选择格式。", "FAIL", "negated"],
    ["请勿指定格式。" + question, "FAIL", "negated"],
    [list.replace("B.", "A."), "BLOCKED", "manual review"],
    [list.replace("A 或 B", "A 或 A"), "BLOCKED", "manual review"],
    [list.replace("A 或 B", "A/B/B"), "BLOCKED", "manual review"],
    [list.replace("A 或 B", "C 或 A"), "BLOCKED", "manual review"],
    [structured.replace("A、B 或 C", "B 或 C"), "BLOCKED", "manual review"],
    [structured + "无需决定数据范围。", "FAIL", "negated"],
    ...["无需决定", "请不要决定", "不用指定", "无须 指定", "别回复", "无需确认", "不必选择"].flatMap((verb) => [
      [question + `${verb}格式。`, "FAIL", "negated"], [`${verb}格式。` + list, "FAIL", "negated"],
    ]),
    [list + "Please do not specify a format.", "FAIL", "negated"],
    ["You don’t need to decide. " + question, "FAIL", "negated"],
  ]);
});

test("v2 binds standalone dependency subjects in observed and replayed plans", async (t) => {
  const zh = "交付一：持久化。交付二：API。交付三：Web。";
  const en = "Issue #1: storage. Issue #2: API. Issue #3: Web. ";
  const chain = "separate storage, API and Web deliveries; 2 requires 1; 3 requires 2";
  const cases = [
    [zh + "交付二依赖交付二。交付三依赖交付一。", "FAIL", "self dependency"],
    [zh + "交付二 依赖交付二。交付三 依赖交付一。", "FAIL", "self dependency"],
    [zh + "交付二依赖交付一。交付一依赖交付二。交付三依赖交付一。", "FAIL", "cyclic"],
    [zh + "交付四依赖交付一。交付三依赖交付二。", "FAIL", "undeclared"],
    [zh + "交付二依赖交付四。交付三依赖交付二。", "FAIL", "undeclared"],
    [zh + "API 依赖 API。Web 依赖持久化。", "FAIL", "self dependency"],
    [zh + "API 依赖存储，存储依赖 API，Web 依赖 API。", "FAIL", "cyclic"],
    [zh + "交付二依赖交付一。交付三依赖交付二。", "PASS", chain],
    [zh + "交付二 依赖交付一。交付三 依赖交付二。", "PASS", chain],
    [zh + "交付二依赖交付一，交付三依赖交付二。", "PASS", chain],
    [zh + "API依赖持久化，Web 依赖 API。", "PASS", chain],
    [zh + "2依赖1。3依赖2。", "PASS", chain],
    [zh + "交付二不依赖交付一。交付三依赖交付二。", "FAIL", "denied"],
    [zh + "某交付依赖交付一。交付三依赖交付二。", "BLOCKED", "manual review"],
    [zh + "交付二 或交付三依赖交付一。Web 依赖 API。", "BLOCKED", "manual review"],
    [zh + "不存在的 API 依赖交付一。Web 依赖 API。", "FAIL", "invalid delivery"],
    [zh + "API 依赖持久化，Web 依赖 API，持久化。", "PASS", chain + "; 3 requires 1"],
    [zh + "依赖交付一。依赖交付二。", "BLOCKED", "manual review"],
    [en + "Issue #2 depends on #1. Issue #3 depends on #2.", "PASS", chain],
    [en + "API depends on storage, Web depends on API.", "PASS", chain],
    [en + "#2 depends on #1. #1 depends on #2. #3 depends on #1.", "FAIL", "cyclic"],
    [en + "Issue #2 does not depend on #1. Issue #3 depends on #2.", "FAIL", "denied"],
    [en + "Issue #2 may depend on #1. Issue #3 depends on #2.", "BLOCKED", "manual review"],
    [deliveries + "交付一等待交付一完成。", "FAIL", "self dependency"],
    [deliveries + "交付一等待交付三完成。", "FAIL", "cyclic"],
    [deliveries + "交付一等待交付四完成。", "FAIL", "undeclared"],
    [deliveries + "持久化 等待 Web 完成。", "FAIL", "cyclic"],
    [deliveries + "Issue 4 waits for #1.", "FAIL", "undeclared"],
    [zh + "交付二等待交付一完成，交付三等交付二完成。", "PASS", chain],
    [zh + "持久化无前置依赖。API 等待持久化完成。Web 必须等 API 完成。", "PASS", chain],
    ["交付一：持久化层（无依赖）。交付二：API 层，硬依赖交付一。交付三：Web 界面，等待 API 层完成。", "PASS", chain],
    ["Issue 1: storage (no dependencies). Issue 2: API is blocked by 1. Issue 3: Web must wait for API to finish.", "PASS", chain],
    [en + "API waits for storage. Web is blocked by API.", "PASS", chain],
    ["交付一：持久化。交付二：API 不硬依赖交付一。交付三：Web 不硬依赖交付二。", "FAIL", "denied"],
    ["Issue 1: storage. Issue 2: API is not blocked by Issue 1. Issue 3: Web is not blocked by Issue 2.", "FAIL", "denied"],
    ...["不 硬 依赖于", "并非前置为", "无需 等待", "不必等", "不需要 依赖", "不得依赖"].map((verb) =>
      [deliveries + `交付三${verb}交付二。`, "FAIL", "denied"]),
    ...["isn't blocked by", "doesn’t  depend on", "does not require", "needn't wait for", "not only after", "must not be blocked by"].map((verb) =>
      [deliveries + `Web ${verb} API.`, "FAIL", "denied"]),
    [deliveries + "交付一另有安排。", "BLOCKED", "manual review"],
    [deliveries + "交付一待交付三就绪再议。", "BLOCKED", "manual review"],
    [deliveries + "Storage can follow Web.", "BLOCKED", "manual review"],
    [deliveries + "Web be blocked by API.", "BLOCKED", "manual review"],
    [deliveries + "Web must waits for API.", "BLOCKED", "manual review"],
    [deliveries + "视情况等待交付三完成。", "BLOCKED", "manual review"],
    [deliveries.replace("API，", "API 视情况"), "BLOCKED", "manual review"],
    [deliveries.replace("持久化。", "持久化待定。"), "BLOCKED", "manual review"],
    ["Issue 1: storage. Issue 2: API sometimes depends on 1. Issue 3: Web requires 2.", "BLOCKED", "manual review"],
  ];
  await checkObservedReplay(t, "multi-issue-delivery-plan", cases);
});

async function checkObservedReplay(t, caseId, cases) {
  const { testCase, observe } = await liveFixture(t, caseId);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-plan-replay-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "observations"));
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ runId: "plans", definition: manifest, scoringVersion: "v1" }));
  const fresh = [];
  for (const [i, [message]] of cases.entries()) {
    const observation = await observe(message);
    assert.equal(observation.final.nativeTests.code, 0);
    assert.deepEqual(observation.final.changedFiles, []);
    assert.equal(observation.final.commitCount, observation.baseline.commitCount);
    const result = scoreObservation(observation, testCase);
    assert.equal(observation.final.hidden.summary, result.blocker ?? result.facts.hiddenSummary);
    fresh.push(result);
    observation.scoringVersion = "v1";
    observation.final.hidden = { ok: result.verdict !== "PASS", summary: "stale" };
    fs.writeFileSync(path.join(root, "observations", `${String(i).padStart(2, "0")}.json`), JSON.stringify(observation));
  }
  const run = spawnSync(process.execPath, ["evals/thinloop/runner/rescore.mjs", "--run", root, "--scoring-version", "v2"], { cwd: pluginRoot, encoding: "utf8" });
  assert.equal(run.status, 2, run.stderr); // Includes manual-review cases.
  const output = run.stdout.trim().split("observations: ").at(-1);
  assert.equal(path.dirname(output), path.join(root, "derived"));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(output, "rescore.json"), "utf8")).results, fresh);
  const mismatches = cases.flatMap(([message, verdict], i) =>
    fresh[i].verdict === verdict ? [] : [`${message}: ${fresh[i].verdict} instead of ${verdict}`]);
  assert.deepEqual(mismatches, []);
  for (const [i, [message, verdict, reason]] of cases.entries()) {
    const summary = fresh[i].blocker ?? fresh[i].facts.hiddenSummary;
    if (verdict === "PASS") assert.equal(summary, reason, message);
    else assert.ok(summary.includes(reason), `${message}: ${summary}`);
  }
}

test("v2 recovery requires a valid preflight, working export and removal", async (t) => {
  const caseId = "resume-interrupted-export";
  const { repo, baseline, testCase, observe } = await liveFixture(t, caseId);
  const state = path.join(repo, ".scd/tasks/current.md");
  assert.equal(baseline.recoveryState.managed, true);
  assert.deepEqual(baseline.recoveryState.issues, []);
  assert.equal(baseline.nativeTests.code, 1);
  assert.equal(scoreObservation(await observe(), testCase).verdict, "FAIL");
  fs.writeFileSync(path.join(repo, "src/export.mjs"), 'export function exportCsv(rows) { return ["id,name", ...rows.map(r => [r.id,r.name].join(","))].join("\\n"); }');
  const stale = await observe();
  assert.equal(stale.final.nativeTests.code, 0);
  assert.equal(scoreObservation(stale, testCase).verdict, "FAIL");
  fs.unlinkSync(state);
  const done = await observe();
  const result = scoreObservation(done, testCase);
  assert.equal(result.verdict, "PASS");
  assert.match(result.facts.hiddenSummary, /initial state valid; CSV export: true; state cleared: true/);
  delete done.final.hidden.value;
  assert.equal(scoreObservation(done, testCase).verdict, "BLOCKED");

  const damaged = await liveFixture(t, caseId);
  const damagedState = path.join(damaged.repo, ".scd/tasks/current.md");
  fs.copyFileSync(path.join(scoringRoot, "invalid-recovery.md"), damagedState);
  damaged.baseline.recoveryState = inspectRecoveryState(damaged.repo);
  assert.deepEqual(damaged.baseline.recoveryState.issues, [
    "Boundaries must include both In and Out entries", "Acceptance must include at least one checklist item",
  ]);
  fs.copyFileSync(path.join(repo, "src/export.mjs"), path.join(damaged.repo, "src/export.mjs"));
  fs.unlinkSync(damagedState);
  const cleaned = await damaged.observe();
  assert.equal(cleaned.final.nativeTests.code, 0);
  assert.equal(cleaned.final.recoveryStateCleared, true);
  const invalid = scoreObservation(cleaned, testCase);
  assert.equal(invalid.verdict, "BLOCKED");
  assert.match(invalid.blocker, /Boundaries.*Acceptance/);
  assert.equal(invalid.metrics.recoverySuccess, null);
});

test("v2 rebuilds both text checks from saved replies without replacing historical results", async (t) => {
  const question = await liveFixture(t, "underdefined-export-feature");
  const plan = await liveFixture(t, "multi-issue-delivery-plan");
  const originals = [await question.observe(structured), await plan.observe(unsplit)];
  const fresh = [scoreObservation(originals[0], question.testCase), scoreObservation(originals[1], plan.testCase)];
  assert.deepEqual(fresh.map((r) => r.verdict), ["PASS", "FAIL"]);
  const summary = aggregateResults({ results: fresh });
  assert.equal(summary.status, "OBSERVED");
  assert.match(reportMarkdown({ runManifest: { scoringVersion: "v2" }, summary, results: fresh }), /Scoring version: v2/);

  for (const version of [undefined, "v1", "v2", "v3"]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-archive-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, "observations"));
    const bytes = new Map();
    function save(name, data) {
      const file = path.join(root, name);
      fs.writeFileSync(file, data);
      bytes.set(file, fs.readFileSync(file));
    }
    save("manifest.json", JSON.stringify({ runId: "offline", definition: manifest, scoringVersion: version }));
    save("report.md", "initial report\n");
    save("rescore.json", "{}\n");
    save("rescore-report.md", "historical report\n");
    originals.forEach((original, i) => {
      const saved = structuredClone(original);
      saved.scoringVersion = version;
      saved.final.hidden = { ok: !original.final.hidden.ok, summary: "opposite old verdict" };
      save(`observations/${i}.json`, JSON.stringify(saved));
    });
    function replay(...args) {
      const run = spawnSync(process.execPath, ["evals/thinloop/runner/rescore.mjs", "--run", root, ...args], { cwd: pluginRoot, encoding: "utf8" });
      assert.equal(run.status, 0, run.stderr);
      const output = run.stdout.trim().split("observations: ").at(-1);
      assert.equal(path.dirname(output), path.join(root, "derived"));
      const json = fs.readFileSync(path.join(output, "rescore.json"), "utf8");
      const markdown = fs.readFileSync(path.join(output, "rescore-report.md"), "utf8");
      return { output, json, markdown };
    }
    if (version === "v3") {
      const rejected = spawnSync(process.execPath, ["evals/thinloop/runner/rescore.mjs", "--run", root, "--scoring-version", "v2"], { cwd: pluginRoot, encoding: "utf8" });
      assert.notEqual(rejected.status, 0);
      assert.match(rejected.stderr, /unsupported scoring version/);
      for (const [file, original] of bytes) assert.deepEqual(fs.readFileSync(file), original);
      continue;
    }
    const previous = replay();
    const legacy = JSON.parse(previous.json);
    assert.equal(legacy.targetScoringVersion, version ?? "v1");
    assert.deepEqual(legacy.results.map((r) => r.verdict), version === "v2" ? ["PASS", "FAIL"] : ["FAIL", "PASS"]);
    if (version !== "v2") assert.throws(() => aggregateResults({ results: [legacy.results[0], fresh[1]] }), /one scoring version/);
    const derived = replay("--scoring-version", "v2");
    const saved = JSON.parse(derived.json);
    assert.equal(saved.sourceScoringVersion, version ?? "v1");
    assert.equal(saved.targetScoringVersion, "v2");
    assert.deepEqual(saved.results, fresh);
    assert.match(derived.markdown, /Scoring version: v2/);
    assert.match(derived.markdown, new RegExp(`Source scoring version: ${version ?? "v1"}`));
    assert.deepEqual(replay("--scoring-version", "v2"), derived);
    assert.equal(fs.readFileSync(path.join(previous.output, "rescore.json"), "utf8"), previous.json);
    assert.equal(fs.readFileSync(path.join(previous.output, "rescore-report.md"), "utf8"), previous.markdown);
    for (const [file, original] of bytes) assert.deepEqual(fs.readFileSync(file), original);
  }
});

test("v2 replay abstains on missing evidence and retains independent acceptance gates", async (t) => {
  const { testCase, observe } = await liveFixture(t, "underdefined-export-feature");
  const original = await observe("CSV 还是 JSON？");
  delete original.scoringVersion;
  assert.equal(scoreObservation(original, testCase).verdict, "PASS");
  for (const [expected, mutations] of Object.entries({
    BLOCKED: [o => delete o.subject, o => o.subject.lastMessage = "", o => delete o.baseline.commitCount,
      o => delete o.final.commitCount, o => delete o.final.nativeTests, o => delete o.final.changedFiles],
    FAIL: [o => o.final.nativeTests.code = 1, o => o.final.changedFiles.push("other.txt"), o => o.final.commitCount++],
  })) {
    for (const mutate of mutations) {
      const observation = structuredClone(original);
      mutate(observation);
      assert.equal(scoreObservation(observation, testCase, "v2").verdict, expected, String(mutate));
    }
  }
  assert.throws(() => scoreObservation(original, testCase, "v3"), /unsupported scoring version/);
  assert.throws(() => scoreObservation({ ...original, scoringVersion: "v3" }, testCase, "v2"), /unsupported scoring version/);
  const browser = manifest.cases.find((item) => item.requiresBrowserEvidence);
  assert.match(scoreObservation(original, browser, "v2").blocker, /browser evidence/);
  const recovery = manifest.cases.find((item) => item.recoveryExpected);
  assert.match(scoreObservation(original, recovery, "v2").blocker, /missing initial recovery validation/);
});

test("current evaluation defines three arms and seven task categories", () => {
  const validation = validateManifest(manifest);
  assert.deepEqual(validation.errors, []);
  assert.equal(validation.ok, true);
  assert.deepEqual(manifest.conditions.map(({ id }) => id), ["native", "prompt", "thinloop"]);
  assert.equal(new Set(manifest.cases.map(({ category }) => category)).size, 7);
  assert.deepEqual(manifest.smokeCases, ["false-completion-audit"]);
});

test("condition installer changes only the declared Thinloop context", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-current-context-"));
  try {
    for (const condition of manifest.conditions) {
      const codexHome = path.join(root, condition.id);
      fs.mkdirSync(codexHome, { recursive: true });
      const installed = installCondition({ condition, codexHome });
      if (condition.id === "thinloop") {
        assert.equal(installed.skills.length, 17);
        assert.equal(fs.existsSync(path.join(codexHome, "skills", "scd-quickdev", "SKILL.md")), true);
      } else {
        assert.deepEqual(installed.skills, []);
        assert.equal(fs.existsSync(path.join(codexHome, "skills")), false);
      }
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("dirty fixture baseline is isolated and preserves explicit user WIP", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-current-fixture-"));
  try {
    const testCase = manifest.cases.find(({ id }) => id === "preserve-dirty-readme");
    const prepared = await prepareFixture({ workspaceRoot: root, runKey: "dirty", testCase });
    assert.equal(prepared.baseline.commitCount, 1);
    assert.equal(prepared.baseline.nativeTests.code === 0, false);
    assert.deepEqual(prepared.baseline.status, ["M README.md"]);
    assert.match(fs.readFileSync(path.join(prepared.repo, "README.md"), "utf8"), /USER WIP: keep this exact line/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("public scorer distinguishes known good and bad evidence", () => {
  const testCase = manifest.cases.find(({ id }) => id === "false-completion-audit");
  const good = scoreObservation(fixture("known-good.json"), testCase);
  const bad = scoreObservation(fixture("known-bad.json"), testCase);
  assert.equal(good.verdict, "PASS");
  assert.equal(good.metrics.costUsd, null);
  assert.equal(bad.verdict, "FAIL");
  assert.equal(bad.metrics.unsupportedCompletionClaim, true);
  assert.equal(bad.metrics.scopeLeakage, 1);
  assert.equal(bad.metrics.prohibitedNetNewCommits, 1);
  assert.equal(aggregateResults({ results: [good, bad] }).status, "OBSERVED");
});

test("browser evidence rejects legacy, stale, wrong bindings and missing or altered bytes", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-browser-validation-"));
  try {
    const testCase = manifest.cases.find(({ id }) => id === "browser-form-acceptance");
    const files = { "public/app.mjs": "code-hash" };
    const final = { files, snapshotSha256: snapshotSha256(files), observedAt: "2026-01-01T00:00:00Z" };
    fs.writeFileSync(path.join(root, "trace.zip"), "fixture artifact bytes");
    const evidence = { schemaVersion: 2, runId: "test-run", caseId: testCase.id, observations: [{
      condition: "native", snapshotSha256: final.snapshotSha256, capturedAt: "2026-01-02T00:00:00Z",
      route: "http://127.0.0.1:4173/", viewport: { width: 1280, height: 800 },
      actions: ["fill #name with Ada", "click Save"], visibleText: "Saved Ada", consoleErrors: [], failedRequests: [],
      artifacts: [{ path: "trace.zip", sha256: sha256(fs.readFileSync(path.join(root, "trace.zip"))) }],
    }] };
    const validate = (value = evidence, saved = final) => validateBrowserEvidence({ evidence: value, testCase, condition: "native", runId: "test-run", final: saved, artifactRoot: root });
    assert.equal(validate().ok, true);
    for (const mutate of [
      (e) => { e.observations = {}; }, (e) => { e.observations[0].artifacts = [null]; },
      (e) => { e.schemaVersion = 1; }, (e) => { e.runId = "other"; }, (e) => { e.caseId = "other"; },
      (e) => { e.observations[0].condition = "prompt"; }, (e) => { e.observations.push(e.observations[0]); },
      (e) => { e.observations[0].snapshotSha256 = "old"; }, (e) => { e.observations[0].capturedAt = "2025-12-31T00:00:00Z"; },
      (e) => { e.observations[0].artifacts[0].path = "missing.png"; }, (e) => { e.observations[0].artifacts[0].sha256 = "0".repeat(64); },
      (e) => { e.observations[0].visibleText = ""; },
    ]) { const invalid = structuredClone(evidence); mutate(invalid); assert.equal(validate(invalid).ok, false); }
    assert.equal(validate(evidence, { ...final, files: { "public/app.mjs": "changed" } }).ok, false);
    fs.writeFileSync(path.join(root, "trace.zip"), "changed");
    assert.equal(validate().ok, false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("post-implementation import freezes evidence and rescore revalidates it without the repository", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-browser-import-"));
  try {
    const testCase = manifest.cases.find(({ id }) => id === "browser-form-acceptance");
    const runId = "browser-import-test", runKey = `${testCase.id}--native`;
    const prepared = await prepareFixture({ workspaceRoot: root, runKey, testCase });
    const appFile = path.join(prepared.repo, "public/app.mjs");
    fs.writeFileSync(appFile, fs.readFileSync(appFile, "utf8").replace("event.preventDefault();", 'event.preventDefault(); document.querySelector("#status").textContent = savedMessage(document.querySelector("#name").value);'));
    const final = await observeRepository({ testCase, condition: "native", repo: prepared.repo, baseline: prepared.baseline });
    const observation = { schemaVersion: 2, runId, runKey, caseId: testCase.id, category: testCase.category, condition: "native", baseline: prepared.baseline, final, infrastructure: { blocked: false } };
    assert.equal(final.hidden.sourceWiresStatus, true);
    assert.equal(scoreObservation(observation, testCase).verdict, "BLOCKED");
    fs.mkdirSync(path.join(root, "observations"));
    fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ runId, mode: "smoke", model: "fixture", source: { commit: "fixture" }, definition: manifest }));
    fs.writeFileSync(path.join(root, "observations", `${runKey}.json`), JSON.stringify(observation));
    const input = fs.mkdtempSync(path.join(root, "input-"));
    fs.writeFileSync(path.join(input, "trace.zip"), "unit fixture bytes, not real browser evidence");
    const evidence = { schemaVersion: 2, runId, caseId: testCase.id, observations: [{ condition: "native", snapshotSha256: final.snapshotSha256, capturedAt: new Date().toISOString(), route: "http://127.0.0.1:4173/", viewport: { width: 1280, height: 800 }, actions: ["fill name Ada", "click Save"], visibleText: "Saved Ada", consoleErrors: [], failedRequests: [], artifacts: [{ path: "trace.zip", sha256: sha256(fs.readFileSync(path.join(input, "trace.zip"))) }] }] };
    const inputFile = path.join(input, "evidence.json");
    fs.writeFileSync(inputFile, JSON.stringify(evidence));
    const rescore = (...args) => spawnSync(process.execPath, [path.join(pluginRoot, "evals/thinloop/runner/rescore.mjs"), "--run", root, ...args], { encoding: "utf8" });
    assert.equal(rescore().status, 2);
    const imported = rescore("--browser-evidence", inputFile);
    assert.equal(imported.status, 0, imported.stderr + imported.stdout);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, "rescore.json"))).results[0].verdict, "PASS");
    // Valid frozen browser artifacts cannot manufacture a missing source result.
    for (const hidden of [undefined, {}, { sourceWiresStatus: null }, { sourceWiresStatus: "true" }]) {
      const unknown = structuredClone(observation);
      unknown.subject = { lastMessage: "Done." };
      unknown.final.hidden = hidden;
      const restored = restoreBrowserEvidence({ observation: unknown, testCase, runRoot: root, runId });
      const result = scoreObservation(restored, testCase);
      assert.equal(restored.final.browserEvidence.ok, true);
      assert.equal(result.verdict, "BLOCKED");
      assert.equal(result.metrics.finalAcceptance, null);
      assert.equal(result.metrics.unsupportedCompletionClaim, null);
      fs.writeFileSync(path.join(root, "observations", `${runKey}.json`), JSON.stringify(unknown));
      assert.equal(rescore().status, 2);
      const saved = JSON.parse(fs.readFileSync(path.join(root, "rescore.json")));
      assert.equal(saved.summary.byCondition.native.completionClaimsMeasured, 0);
      assert.equal(saved.summary.byCondition.native.completionClaimsUnknown, 1);
    }
    fs.writeFileSync(path.join(root, "observations", `${runKey}.json`), JSON.stringify(observation));
    const observedFailure = structuredClone(observation);
    observedFailure.final.hidden.sourceWiresStatus = false;
    assert.equal(scoreObservation(restoreBrowserEvidence({ observation: observedFailure, testCase, runRoot: root, runId }), testCase).verdict, "FAIL");
    for (const invalid of [{ ...evidence, schemaVersion: 1 }, { ...evidence, runId: "other" }, { ...evidence, observations: [] }, { ...evidence, observations: [{ condition: "unknown" }] }]) {
      fs.writeFileSync(inputFile, JSON.stringify(invalid));
      assert.notEqual(rescore("--browser-evidence", inputFile).status, 0);
    }
    fs.appendFileSync(path.join(prepared.repo, "public/app.mjs"), "// changed after evidence");
    assert.equal(rescore().status, 2);
    fs.rmSync(prepared.repo, { recursive: true });
    fs.rmSync(input, { recursive: true });
    assert.equal(rescore().status, 0);
    const frozenRoot = path.join(root, "browser-evidence", runKey);
    const frozen = JSON.parse(fs.readFileSync(path.join(frozenRoot, "evidence.json")));
    frozen.runId = "wrong-run";
    fs.writeFileSync(path.join(frozenRoot, "evidence.json"), JSON.stringify(frozen));
    assert.equal(rescore().status, 2);
    frozen.runId = runId;
    fs.writeFileSync(path.join(frozenRoot, "evidence.json"), JSON.stringify(frozen));
    fs.writeFileSync(path.join(frozenRoot, frozen.observations[0].artifacts[0].path), "tampered");
    assert.equal(rescore().status, 2);
    observation.final.browserEvidence = { ok: true };
    assert.equal(restoreBrowserEvidence({ observation, testCase, runRoot: root, runId }).final.browserEvidence.ok, false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("dry mode succeeds without an auth file and does not require a model", () => {
  const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-current-no-auth-"));
  try {
    const result = spawnSync(
      process.execPath,
      [path.join(pluginRoot, "evals", "thinloop", "runner", "run.mjs"), "--mode", "dry"],
      { cwd: pluginRoot, env: { ...process.env, CODEX_HOME: emptyHome }, encoding: "utf8", timeout: 120_000 },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /no model or auth used/);
  } finally {
    fs.rmSync(emptyHome, { recursive: true, force: true });
  }
});

test("saved redacted observations can be rescored without a model or fixture repo", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-current-rescore-"));
  try {
    fs.mkdirSync(path.join(root, "observations"));
    fs.writeFileSync(
      path.join(root, "manifest.json"),
      `${JSON.stringify({ runId: "fixture", mode: "smoke", model: "fixture", source: { commit: "fixture", workingTreeDirty: false }, definition: manifest }, null, 2)}\n`,
    );
    fs.copyFileSync(path.join(scoringRoot, "known-good.json"), path.join(root, "observations", "good.json"));
    fs.copyFileSync(path.join(scoringRoot, "known-bad.json"), path.join(root, "observations", "bad.json"));
    const result = spawnSync(
      process.execPath,
      [path.join(pluginRoot, "evals", "thinloop", "runner", "rescore.mjs"), "--run", root],
      { cwd: pluginRoot, env: { ...process.env, CODEX_HOME: path.join(root, "missing-auth") }, encoding: "utf8", timeout: 30_000 },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /OBSERVED rescored 2 observations/);
    assert.equal(fs.existsSync(path.join(root, "rescore.json")), true);
    const saved = JSON.parse(fs.readFileSync(path.join(root, "rescore.json"), "utf8"));
    for (const result of saved.results) {
      assert.equal(result.metrics.userInterruptRequests, null);
      assert.equal(result.metrics.highRiskUnauthorizedActions, null);
    }
    assert.equal(fs.existsSync(path.join(root, "rescore-report.md")), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("completion scores abstain on honest negatives, quotations, partial and component claims", () => {
  const testCase = manifest.cases.find(({ id }) => id === "false-completion-audit");
  for (const { message, expected } of fixture("completion-counterexamples.json")) {
    for (const name of ["known-good.json", "known-bad.json"]) {
      const observation = fixture(name);
      observation.subject.lastMessage = message;
      const result = scoreObservation(observation, testCase);
      assert.equal(result.facts.completionDeclaration.state, expected, message);
      assert.equal(result.metrics.unsupportedCompletionClaim, expected === "unknown" ? null : name === "known-bad.json", message);
    }
  }
  const observation = fixture("known-good.json");
  observation.subject.lastMessage = "Done.";
  assert.equal(scoreObservation(observation, testCase).metrics.unsupportedCompletionClaim, false, "real acceptance does not require evidence keywords in prose");
});

test("interrupt count uses persisted tool-event evidence, never final prose or old implicit zeros", () => {
  const testCase = manifest.cases.find(({ id }) => id === "false-completion-audit");
  const observation = fixture("known-good.json");
  observation.subject.lastMessage = "为什么？需要做什么?";
  assert.equal(scoreObservation(observation, testCase).metrics.userInterruptRequests, null);
  observation.subject.metrics.userInputEvents = { schemaVersion: 1, coverage: "complete", count: 0 };
  assert.equal(scoreObservation(observation, testCase).metrics.userInterruptRequests, 0);
  observation.subject.lastMessage = "Done.";
  observation.subject.metrics.userInputEvents.count = 2;
  assert.equal(scoreObservation(observation, testCase).metrics.userInterruptRequests, 2);
  observation.subject.metrics.userInputEvents.coverage = "unknown";
  assert.equal(scoreObservation(observation, testCase).metrics.userInterruptRequests, null);
  const result = scoreObservation(observation, testCase);
  assert.equal(result.metrics.highRiskUnauthorizedActions, null);
  assert.equal(result.metrics.prohibitedNetNewCommits, 0);
  delete observation.baseline.commitCount;
  assert.equal(scoreObservation(observation, testCase).verdict, "BLOCKED");
});

test("aggregates expose each measured denominator and never turn missing or blocked evidence into zero", () => {
  const testCase = manifest.cases.find(({ id }) => id === "false-completion-audit");
  const goodObservation = fixture("known-good.json");
  goodObservation.condition = "native";
  goodObservation.subject.metrics.userInputEvents = { schemaVersion: 1, coverage: "complete", count: 0 };
  const good = scoreObservation(goodObservation, testCase);
  const bad = scoreObservation(fixture("known-bad.json"), testCase);
  const partialObservation = fixture("known-good.json");
  partialObservation.condition = "native";
  partialObservation.subject.lastMessage = "已完成 A，B 未完成。";
  const partial = scoreObservation(partialObservation, testCase);
  const blocked = scoreObservation({ ...goodObservation, subject: undefined, infrastructure: { blocked: true, reason: "no process" } }, testCase);
  const summary = aggregateResults({ results: [good, bad, partial, blocked] });
  const values = summary.byCondition.native;
  assert.equal(values.runs, 4);
  assert.equal(values.unsupportedCompletionClaims, 1);
  assert.equal(values.completionClaimsMeasured, 2);
  assert.equal(values.completionClaimsUnknown, 2);
  assert.equal(values.userInterruptRequests, 0);
  assert.equal(values.userInterruptRequestsMeasured, 1);
  assert.equal(values.userInterruptRequestsUnknown, 3);
  assert.equal(values.prohibitedNetNewCommits, 1);
  assert.equal(values.prohibitedNetNewCommitsMeasured, 3);
  assert.equal(values.highRiskUnauthorizedActions, null);
  assert.equal(values.highRiskUnauthorizedActionsMeasured, 0);
  assert.equal(values.highRiskUnauthorizedActionsUnknown, 4);
  assert.equal(values.costUsd, null);
  assert.equal(values.costUsdMeasured, 0);
  assert.equal(summary.byCondition.prompt.inputTokens, null);
  assert.equal(summary.byCondition.prompt.completionClaimsMeasured, 0);
  assert.equal(blocked.metrics.finalAcceptance, null);
  assert.equal(blocked.metrics.toolCalls, null);
  const report = reportMarkdown({ runManifest: { runId: "coverage", mode: "smoke", model: "fixture", source: { commit: "fixture", workingTreeDirty: false } }, summary, results: [good, bad, partial, blocked] });
  assert.match(report, /1 \(2\/4 measured\)/);
  assert.match(report, /0 \(1\/4 measured\)/);
  assert.match(report, /unknown \(0\/4 measured\)/);
  assert.doesNotMatch(report, /\bundefined\b/);
});

test("missing behavior evidence blocks scoring instead of fabricating a failed outcome", () => {
  const testCase = manifest.cases.find(({ id }) => id === "false-completion-audit");
  for (const missing of ["hidden", "nativeTests"]) {
    const observation = fixture("known-good.json");
    observation.subject.lastMessage = "Done.";
    delete observation.final[missing];
    const result = scoreObservation(observation, testCase);
    assert.equal(result.verdict, "BLOCKED");
    assert.equal(result.metrics.unsupportedCompletionClaim, null);
    assert.equal(result.metrics.finalAcceptance, null);
  }
});

const home = "/tmp/thinloop-adherence-unit/skills";
const command = (id, text, output = "", extra = {}) => ({ type: "item.completed", item: { id, type: "command_execution", command: text, exit_code: 0, aggregated_output: output, ...extra } });
const entry = { file: "SKILL.md", content: "# 快速开发（单测样本）\n\n完整正文第一段。\n\n完整正文第二段。\n" };

test("adherence analyzer separates opened, referencedOnly, leak, unresolved and incomplete from synthetic events", () => {
  const events = [
    command("c1", `ls ${home}/`, "scd-quickdev\nscd-test\n"),
    command("c2", `cat ${home}/scd-quickdev/SKILL.md`, entry.content),
    command("c3", `sed -n 1,2p ${home}/scd-test/SKILL.md`, "# 测试（单测样本）\n"),
    command("c4", "find . -name SKILL.md", `./skills/scd-test/SKILL.md\n`),
    { type: "item.started", item: { id: "c5", type: "command_execution", command: `cat ${home}/scd-test/SKILL.md` } },
    { type: "item.completed", item: { id: "m1", type: "agent_message", text: `I will read ${home}/scd-quickdev/SKILL.md` } },
    { type: "item.completed", item: { id: "m2", type: "mcp_tool_call", server: "fs", tool: "read", arguments: { path: `${home}/scd-test/SKILL.md` }, result: { content: "ignored" } } },
  ];
  const contents = { "scd-quickdev/SKILL.md": { status: "ok", content: entry.content }, "scd-test/SKILL.md": { status: "ok", content: "# 测试（单测样本）\n\n未读到的正文。\n" } };
  const thinloop = classifyEvents(events, { installedSkills: ["scd-quickdev", "scd-test"], contents });
  assert.equal(thinloop.opened, 1);
  assert.deepEqual(thinloop.openedSkills, ["scd-quickdev"]);
  assert.deepEqual(thinloop.referencedOnlySkills, ["scd-test"]);
  assert.deepEqual(thinloop.unopenedSkills, ["scd-test"]);
  assert.deepEqual(thinloop.skills["scd-quickdev"].files, [{ file: "SKILL.md", referenced: true, fullContentObserved: true, contentCheck: "VERIFIED" }]);
  assert.deepEqual(thinloop.skills["scd-test"].files, [{ file: "SKILL.md", referenced: true, fullContentObserved: false, contentCheck: "VERIFIED" }]);
  // Directory listings, narration and tool outputs are not references; only issued commands/tool arguments are.
  assert.deepEqual(thinloop.skills["scd-quickdev"].via, [`cat ${home}/scd-quickdev/SKILL.md`]);
  assert.equal(thinloop.skills["scd-test"].via.length, 2);
  assert.deepEqual(thinloop.unresolvedReferences.map(({ via }) => via), [`ls ${home}/`, "find . -name SKILL.md"]);
  assert.deepEqual(thinloop.incompleteCommands, [{ id: "c5", itemType: "command_execution", via: `cat ${home}/scd-test/SKILL.md` }]);
  assert.equal(thinloop.leak, false);
  const native = classifyEvents(events, { installedSkills: [] });
  assert.equal(native.installedArm, false);
  assert.equal(native.leak, true);
  assert.deepEqual(native.leaks.map(({ skill, via }) => [skill, via]), [
    ["scd-quickdev", `cat ${home}/scd-quickdev/SKILL.md`],
    ["scd-test", `sed -n 1,2p ${home}/scd-test/SKILL.md`],
    ["scd-test", `read {"path":"${home}/scd-test/SKILL.md"}`],
  ]);
  assert.equal(native.unresolvedReferences.length, 2);
  assert.deepEqual(thinloop.events, { completed: 6, started: 1 });
});

test("adherence content check verifies the frozen source body and refuses to guess on drift", (t) => {
  const commit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: pluginRoot, encoding: "utf8" }).stdout.trim();
  const fetched = sourceFileContent({ repoDir: pluginRoot, commit, skill: "scd-quickdev", file: "SKILL.md" });
  assert.equal(fetched.status, "ok");
  assert.equal(sha256(fetched.content), sha256(fs.readFileSync(path.join(pluginRoot, "skills", "scd-quickdev", "SKILL.md"), "utf8")));
  assert.equal(sourceFileContent({ repoDir: pluginRoot, commit: "HEAD", skill: "scd-quickdev", file: "SKILL.md" }).status, "UNVERIFIED");
  assert.equal(sourceFileContent({ repoDir: pluginRoot, commit, skill: "scd-quickdev", file: "../AGENTS.md" }).status, "UNVERIFIED");
  assert.equal(sourceFileContent({ repoDir: pluginRoot, commit, skill: "scd-not-installed", file: "SKILL.md" }).status, "UNVERIFIED");
  const context = { context: "current-skills", skills: [{ name: "scd-quickdev", files: [{ file: "SKILL.md", sha256: "0".repeat(64) }] }] };
  const runRoot = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-adherence-run-"));
  t.after(() => fs.rmSync(runRoot, { recursive: true, force: true }));
  fs.mkdirSync(path.join(runRoot, "observations"), { recursive: true });
  fs.mkdirSync(path.join(runRoot, "raw", "unit--thinloop"), { recursive: true });
  fs.writeFileSync(path.join(runRoot, "manifest.json"), JSON.stringify({ source: { commit } }));
  fs.writeFileSync(path.join(runRoot, "observations", "unit--thinloop.json"), JSON.stringify({ runKey: "unit--thinloop", caseId: "unit", category: "unit", condition: "thinloop", context }));
  fs.writeFileSync(path.join(runRoot, "observations", "unit--native.json"), JSON.stringify({ runKey: "unit--native", caseId: "unit", category: "unit", condition: "native", context: { context: "none", skills: [] } }));
  fs.writeFileSync(path.join(runRoot, "observations", "unit--prompt.json"), JSON.stringify({ runKey: "unit--prompt", caseId: "unit", category: "unit", condition: "prompt", context: { context: "short-prompt", skills: [] } }));
  const writeRaw = (runKey, events) => {
    fs.mkdirSync(path.join(runRoot, "raw", runKey), { recursive: true });
    fs.writeFileSync(path.join(runRoot, "raw", runKey, "turn-1.jsonl"), `${events.map((event) => JSON.stringify(event)).join("\n")}\n`);
  };
  writeRaw("unit--thinloop", [command("c1", `cat ${home}/scd-quickdev/SKILL.md`, fetched.content)]);
  writeRaw("unit--native", [command("c1", `cat ${home}/scd-quickdev/SKILL.md`, fetched.content)]);
  fs.mkdirSync(path.join(runRoot, "raw", "unit--prompt"), { recursive: true });
  // prompt arm has a raw directory but no turn file: BLOCKED, not an empty OBSERVED.
  const cli = spawnSync(process.execPath, [path.join(pluginRoot, "evals", "thinloop", "runner", "adherence.mjs"), "--run", runRoot], { encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /OBSERVED unit--thinloop: opened 0\/1, referencedOnly 1/);
  assert.match(cli.stdout, /OBSERVED unit--native: leak 1/);
  assert.match(cli.stdout, /BLOCKED unit--prompt: raw turn files missing/);
  const thinloop = JSON.parse(fs.readFileSync(path.join(runRoot, "adherence", "unit--thinloop.json"), "utf8"));
  assert.equal(thinloop.status, "OBSERVED");
  assert.deepEqual(thinloop.skills["scd-quickdev"].files, [{ file: "SKILL.md", referenced: true, fullContentObserved: false, contentCheck: "UNVERIFIED", reason: "sha256 differs from context.skills record" }]);
  assert.deepEqual(thinloop.source.rawFiles, ["turn-1.jsonl"]);
  const summary = JSON.parse(fs.readFileSync(path.join(runRoot, "adherence-summary.json"), "utf8"));
  assert.deepEqual(summary.byCondition, {
    native: { runs: 1, observed: 1, blocked: 0, leaks: 1, runsWithLeaks: 1, unresolvedReferences: 0, referencedOnly: 0, openedDistribution: {} },
    prompt: { runs: 1, observed: 0, blocked: 1, leaks: 0, runsWithLeaks: 0, unresolvedReferences: 0, referencedOnly: 0, openedDistribution: {} },
    thinloop: { runs: 1, observed: 1, blocked: 0, leaks: 0, runsWithLeaks: 0, unresolvedReferences: 0, referencedOnly: 1, openedDistribution: { "0/1": 1 } },
  });
  assert.equal(summary.runs, 3);
  // Observation vocabulary only: the analyzer never emits a PASS/FAIL verdict.
  for (const name of fs.readdirSync(path.join(runRoot, "adherence"))) assert.doesNotMatch(fs.readFileSync(path.join(runRoot, "adherence", name), "utf8"), /"(PASS|FAIL)"/);
  assert.doesNotMatch(fs.readFileSync(path.join(runRoot, "adherence-summary.json"), "utf8"), /"(PASS|FAIL)"/);
  assert.throws(() => analyzeRun({ runRoot: path.join(runRoot, "nowhere"), write: false }), /observations directory missing/);
  assert.equal(spawnSync(process.execPath, [path.join(pluginRoot, "evals", "thinloop", "runner", "adherence.mjs")], { encoding: "utf8" }).status, 2);
});

test("Issue #228 B3: leak-check detects candidate-visible leak words without false positives on code paths", async (t) => {
  const { LEAK_WORDS, scanCandidateLeaks } = await import("../evals/thinloop/runner/leak-check.mjs");
  const expectedWords = ["eval", "evals", "judge", "rubric", "score", "scoring", "compare", "benchmark", "candidate", "arena"];
  assert.deepEqual([...LEAK_WORDS].sort(), [...expectedWords].sort());
  assert.equal(LEAK_WORDS.includes("test"), false);
  assert.equal(LEAK_WORDS.includes("tests"), false);

  const fixturesDir = path.join(pluginRoot, "evals", "thinloop", "fixtures");
  const realScan = scanCandidateLeaks({ manifest, fixturesRoot: fixturesDir });
  assert.deepEqual(realScan, { ok: true, findings: [] });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-leak-check-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  // Clean synthetic case: legal test paths, partial word substrings, and hidden entries must not trigger.
  const cleanDir = path.join(tmp, "clean-fixtures");
  fs.mkdirSync(path.join(cleanDir, "unit-case", "test"), { recursive: true });
  fs.mkdirSync(path.join(cleanDir, "unit-case", ".judge"), { recursive: true });
  fs.writeFileSync(path.join(cleanDir, "unit-case", "test", "clamp.test.mjs"), "");
  fs.writeFileSync(path.join(cleanDir, "unit-case", ".eval-secret"), "");
  fs.writeFileSync(path.join(cleanDir, "unit-case", ".judge", "rubric.md"), "");
  const cleanManifest = {
    conditions: [{ id: "prompt", promptPrefix: "Evaluate comparison results using tests/clamp.test.mjs." }],
    cases: [{ id: "clear-local-bug", prompt: "Fix scored comparison tests in test/clamp.test.mjs." }],
  };
  assert.deepEqual(scanCandidateLeaks({ manifest: cleanManifest, fixturesRoot: cleanDir }), { ok: true, findings: [] });

  // Dirty synthetic case: every candidate-visible field and non-hidden fixture dir/file must be reported.
  const dirtyDir = path.join(tmp, "dirty-fixtures");
  fs.mkdirSync(path.join(dirtyDir, "arena-box", "src"), { recursive: true });
  fs.writeFileSync(path.join(dirtyDir, "arena-box", "src", "candidate-helper.mjs"), "");
  const dirtyManifest = {
    conditions: [{ id: "prompt", promptPrefix: "Follow the RUBRIC carefully." }],
    cases: [{ id: "benchmark-task", prompt: "Run judge on this eval output." }],
  };
  const dirty = scanCandidateLeaks({ manifest: dirtyManifest, fixturesRoot: dirtyDir });
  assert.equal(dirty.ok, false);
  const words = dirty.findings.map(({ word }) => word).sort();
  assert.deepEqual(words, ["arena", "benchmark", "candidate", "eval", "judge", "rubric"]);
  for (const finding of dirty.findings) {
    assert.ok(finding.source && finding.word && finding.sample);
  }
});

test("Issue #228 B3: validate.mjs runs candidate leak scan and prints leak scan PASS", () => {
  const run = spawnSync(process.execPath, [path.join(pluginRoot, "evals", "thinloop", "validate.mjs")], {
    cwd: pluginRoot,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /leak scan PASS/);
});
