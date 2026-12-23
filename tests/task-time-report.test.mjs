import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  DEFAULT_GAP_MS,
  bucketGaps,
  buildReport,
  collectReport,
  readRollout,
  sumTokens,
} from "../scripts/task-time-report.mjs";

function tempHostDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "task-time-report-test-"));
}

function writeRollout(hostDir, session, records) {
  const dir = path.join(hostDir, "rollout");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `model-io-${session}.jsonl`),
    records.map((record) => JSON.stringify(record)).join("\n") + "\n",
    "utf8",
  );
}

function callRecord({ start, end, durationMs, input = 100, output = 10 }) {
  return {
    startedAt: new Date(start).toISOString(),
    completedAt: new Date(end).toISOString(),
    durationMs,
    model: { providerId: "p", modelId: "m" },
    usage: { inputTokens: input, outputTokens: output, totalTokens: input + output, cacheReadTokens: 0 },
  };
}

test("readRollout 解析、排序并跳过坏行", () => {
  const hostDir = tempHostDir();
  const good = callRecord({ start: 1_000, end: 5_000, durationMs: 4_000 });
  const later = callRecord({ start: 10_000, end: 12_000, durationMs: 2_000 });
  const file = path.join(hostDir, "rollout", "model-io-sess_t.jsonl");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(later)}\nnot-json\n\n${JSON.stringify(good)}\n`, "utf8");
  const { calls, badLineCount } = readRollout(file);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].startedAt, 1_000);
  assert.equal(badLineCount, 1);
});

test("sumTokens 聚合并容忍缺失 usage", () => {
  const tokens = sumTokens([
    { usage: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 5 } },
    { usage: null },
    { usage: { inputTokens: 1, outputTokens: 1 } },
  ]);
  assert.deepEqual(tokens, { input: 11, output: 3, cacheRead: 5 });
});

test("bucketGaps：恰等于阈值不计入，超过且无重叠记 user/host", () => {
  const calls = [
    { startedAt: 0, completedAt: 1_000 },
    // gap1 = 120_000，恰等于阈值，不计入
    { startedAt: 1_000 + DEFAULT_GAP_MS, completedAt: 2_000 + DEFAULT_GAP_MS },
    // gap2 = 498_000 > 阈值，计入
    { startedAt: 500_000 + DEFAULT_GAP_MS, completedAt: 501_000 + DEFAULT_GAP_MS },
  ];
  const gaps = bucketGaps(calls, [], DEFAULT_GAP_MS);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].bucket, "user/host");
  assert.equal(gaps[0].gapMs, 498_000);
});

test("bucketGaps：与子代理区间重叠记 subagent 并标注来源", () => {
  const calls = [
    { startedAt: 0, completedAt: 1_000 },
    { startedAt: 200_000, completedAt: 201_000 },
  ];
  const spans = [{ label: "flash-worker:探针", start: 2_000, end: 199_000 }];
  const gaps = bucketGaps(calls, spans, DEFAULT_GAP_MS);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].bucket, "subagent");
  assert.deepEqual(gaps[0].overlappedAgents, ["flash-worker:探针"]);
});

test("buildReport：rollout 与产物齐全时不降级", () => {
  const { markdown, degraded } = buildReport({
    session: "s1",
    main: {
      calls: [
        { startedAt: 0, completedAt: 1_000, durationMs: 1_000, model: "p/m", usage: { inputTokens: 10, outputTokens: 1, cacheReadTokens: 0 } },
        { startedAt: 500_000, completedAt: 501_000, durationMs: 1_000, model: "p/m", usage: { inputTokens: 10, outputTokens: 1, cacheReadTokens: 0 } },
      ],
      badLineCount: 0,
    },
    subagents: [],
    artifacts: [{ file: "a.json", mtime: 400_000 }],
    gapMs: DEFAULT_GAP_MS,
  });
  assert.equal(degraded, false);
  assert.match(markdown, /# 任务耗时报告：s1/);
  assert.match(markdown, /疑似用户\/宿主等待/);
});

test("buildReport：无 rollout 时降级且不虚构模型调用", () => {
  const { markdown, degraded } = buildReport({
    session: "s2",
    main: null,
    subagents: [],
    artifacts: [
      { file: "a.json", mtime: 100_000 },
      { file: "b.json", mtime: 300_000 },
    ],
    gapMs: DEFAULT_GAP_MS,
  });
  assert.equal(degraded, true);
  assert.match(markdown, /降级声明/);
  assert.doesNotMatch(markdown, /主会话 [1-9]/);
});

test("collectReport：子代理 metadata 关联其 rollout 并计入子代理等待", () => {
  const hostDir = tempHostDir();
  const session = "sess_parent";
  writeRollout(hostDir, session, [
    callRecord({ start: 0, end: 1_000, durationMs: 1_000 }),
    callRecord({ start: 300_000, end: 301_000, durationMs: 1_000 }),
  ]);
  writeRollout(hostDir, "sess_subagent_agent_x", [
    callRecord({ start: 5_000, end: 290_000, durationMs: 285_000, input: 50, output: 5 }),
  ]);
  const agentsDir = path.join(hostDir, "agents", session, "agent_x");
  fs.mkdirSync(agentsDir, { recursive: true });
  fs.writeFileSync(
    path.join(agentsDir, "metadata.json"),
    JSON.stringify({
      agentId: "agent_x",
      childSessionId: "sess_subagent_agent_x",
      profileId: "flash-worker",
      description: "探针",
      createdAt: "2026-12-23T00:00:00.000Z",
    }),
    "utf8",
  );
  const { markdown, degraded } = collectReport({ hostDir, session });
  assert.equal(degraded, false);
  assert.match(markdown, /子代理：1 个/);
  assert.match(markdown, /flash-worker \| 探针/);
  assert.match(markdown, /子代理执行等待：4m 5[0-9]s/);
});

test("collectReport：宿主目录不存在时抛出明确错误", () => {
  const missing = path.join(os.tmpdir(), `no-such-${Date.now()}`);
  assert.throws(() => collectReport({ hostDir: missing, session: "s" }), /宿主目录不存在/);
});
