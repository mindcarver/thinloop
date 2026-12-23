#!/usr/bin/env node
// 任务耗时报告：聚合 ZCode 宿主已落盘的模型调用、子代理运行与工具产物记录。
// 只读工具，不写入宿主目录任何内容。Refs #184

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_HOST_DIR = () => path.join(os.homedir(), ".zcode", "cli");
export const DEFAULT_GAP_MS = 120_000;

function parseJsonLine(line, badLines) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    badLines.count += 1;
    return null;
  }
}

/** 读取一个 rollout jsonl，返回按 startedAt 升序的调用数组。 */
export function readRollout(file) {
  const badLines = { count: 0 };
  const text = fs.readFileSync(file, "utf8");
  const calls = text
    .split("\n")
    .map((line) => parseJsonLine(line, badLines))
    .filter((record) => record && record.startedAt && record.completedAt)
    .map((record) => ({
      startedAt: Date.parse(record.startedAt),
      completedAt: Date.parse(record.completedAt),
      durationMs: Number.isFinite(record.durationMs) ? record.durationMs : null,
      model: record.model ? `${record.model.providerId}/${record.model.modelId}` : "unknown",
      usage: record.usage ?? record.response?.usage ?? null,
    }))
    .sort((a, b) => a.startedAt - b.startedAt);
  return { calls, badLineCount: badLines.count };
}

export function sumTokens(calls) {
  return calls.reduce(
    (acc, call) => {
      if (!call.usage) return acc;
      acc.input += call.usage.inputTokens ?? 0;
      acc.output += call.usage.outputTokens ?? 0;
      acc.cacheRead += call.usage.cacheReadTokens ?? 0;
      return acc;
    },
    { input: 0, output: 0, cacheRead: 0 },
  );
}

/**
 * 主会话相邻调用间隙分桶。
 * gap > gapMs 且不与任何子代理运行区间重叠 → user/host；重叠 → subagent。
 * 区间半开 [start, end)，gap 恰等于 gapMs 不计入（与验收 A2 一致）。
 */
export function bucketGaps(mainCalls, subagentSpans, gapMs = DEFAULT_GAP_MS) {
  const gaps = [];
  for (let i = 1; i < mainCalls.length; i += 1) {
    const prev = mainCalls[i - 1];
    const next = mainCalls[i];
    const gapStart = prev.completedAt;
    const gapEnd = next.startedAt;
    const gapMsActual = gapEnd - gapStart;
    if (!(gapMsActual > gapMs)) continue;
    const overlapping = subagentSpans.filter(
      (span) => span.end > gapStart && span.start < gapEnd,
    );
    gaps.push({
      startIso: new Date(gapStart).toISOString(),
      endIso: new Date(gapEnd).toISOString(),
      gapMs: gapMsActual,
      bucket: overlapping.length > 0 ? "subagent" : "user/host",
      overlappedAgents: overlapping.map((span) => span.label),
    });
  }
  return gaps;
}

export function fmtMs(ms) {
  if (!Number.isFinite(ms)) return "n/a";
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function listSessions(hostDir) {
  const rolloutDir = path.join(hostDir, "rollout");
  if (!fs.existsSync(rolloutDir)) return [];
  return fs
    .readdirSync(rolloutDir)
    .filter((name) => /^model-io-(?!sess_subagent_)[\w-]+\.jsonl$/.test(name))
    .map((name) => {
      const file = path.join(rolloutDir, name);
      return { session: name.slice("model-io-".length, -".jsonl".length), mtime: fs.statSync(file).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
}

function loadSubagents(hostDir, session) {
  const agentsDir = path.join(hostDir, "agents", session);
  if (!fs.existsSync(agentsDir)) return [];
  return fs
    .readdirSync(agentsDir)
    .filter((name) => name.startsWith("agent_"))
    .map((name) => {
      const metaFile = path.join(agentsDir, name, "metadata.json");
      if (!fs.existsSync(metaFile)) return null;
      try {
        const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
        return {
          agentId: meta.agentId,
          childSessionId: meta.childSessionId,
          profileId: meta.profileId ?? "unknown",
          description: meta.description ?? "",
          createdAt: meta.createdAt ?? null,
          model: meta.profileSnapshot?.modelSelection
            ? `${meta.profileSnapshot.modelSelection.providerId}/${meta.profileSnapshot.modelSelection.modelId}`
            : "unknown",
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function loadArtifacts(hostDir, session) {
  const dir = path.join(hostDir, "artifacts", session);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push({ file: path.relative(dir, full), mtime: fs.statSync(full).mtimeMs });
    }
  };
  walk(dir);
  return out.sort((a, b) => a.mtime - b.mtime);
}

export function buildReport({ session, main, subagents, artifacts, gapMs }) {
  const lines = [];
  lines.push(`# 任务耗时报告：${session}`);
  lines.push("");
  lines.push("> 分桶为推断口径：模型推理=每次调用 durationMs 合计；");
  lines.push("> 「子代理执行等待」= 子代理首末调用覆盖区间扣除其内部推理合计；");
  lines.push("> 「user/host 等待」= 相邻主会话调用间隙 > 阈值且不落在子代理运行区间。推断值不作精确测量。");
  lines.push("");

  if (!main && artifacts.length === 0) {
    lines.push("数据源缺失：无 rollout 记录、无工具产物，无法统计。");
    return { markdown: lines.join("\n"), degraded: true };
  }

  const degradedSources = [];
  if (!main) degradedSources.push("主会话 rollout（缺）");
  if (subagents.some((agent) => !agent.rollout)) degradedSources.push(`子代理 rollout（缺 ${subagents.filter((a) => !a.rollout).length} 个）`);
  if (degradedSources.length > 0) {
    lines.push(`**降级声明**：${degradedSources.join("；")}，相关数字按现有数据口径输出。`);
    lines.push("");
  }

  const mainCalls = main ? main.calls : [];
  const allCalls = [
    ...mainCalls,
    ...subagents.flatMap((agent) => (agent.rollout ? agent.rollout.calls : [])),
  ];
  const firstAt = allCalls.length
    ? Math.min(...allCalls.map((c) => c.startedAt))
    : Math.min(...artifacts.map((a) => a.mtime), Number.MAX_SAFE_INTEGER);
  const lastActivity = Math.max(
    ...allCalls.map((c) => c.completedAt),
    ...artifacts.map((a) => a.mtime),
    firstAt,
  );

  lines.push("## 概览");
  lines.push("");
  lines.push(`- 时间跨度：${new Date(firstAt).toISOString()} → ${new Date(lastActivity).toISOString()}（${fmtMs(lastActivity - firstAt)}）`);
  lines.push(`- 模型调用：主会话 ${mainCalls.length} 次，子代理 ${allCalls.length - mainCalls.length} 次`);
  const tokens = sumTokens(allCalls);
  lines.push(`- Token（合计）：输入 ${tokens.input.toLocaleString()}（缓存读 ${tokens.cacheRead.toLocaleString()}），输出 ${tokens.output.toLocaleString()}`);
  lines.push(`- 子代理：${subagents.length} 个`);
  lines.push("");

  if (subagents.length > 0) {
    lines.push("## 子代理明细");
    lines.push("");
    lines.push("| profile | 描述 | 调用次数 | 推理合计 | 区间跨度 | 执行等待 | 创建时间 |");
    lines.push("|---|---|---:|---:|---:|---:|---|");
    for (const agent of subagents) {
      const calls = agent.rollout ? agent.rollout.calls : [];
      const dur = calls.reduce((sum, c) => sum + (c.durationMs ?? 0), 0);
      const span = calls.length > 0 ? calls[calls.length - 1].completedAt - calls[0].startedAt : 0;
      const execWait = Math.max(span - dur, 0);
      lines.push(`| ${agent.profileId} | ${agent.description || "-"} | ${calls.length} | ${fmtMs(dur)} | ${fmtMs(span)} | ${fmtMs(execWait)} | ${agent.createdAt ?? "-"} |`);
    }
    lines.push("");
  }

  const subagentSpans = subagents
    .filter((agent) => agent.rollout && agent.rollout.calls.length > 0)
    .map((agent) => ({
      label: `${agent.profileId}:${(agent.description || agent.agentId).slice(0, 20)}`,
      start: agent.rollout.calls[0].startedAt,
      end: agent.rollout.calls[agent.rollout.calls.length - 1].completedAt,
    }));
  const gaps = mainCalls.length > 1 ? bucketGaps(mainCalls, subagentSpans, gapMs) : [];
  const inferenceMs = allCalls.reduce((sum, c) => sum + (c.durationMs ?? 0), 0);
  const userHostGaps = gaps.filter((g) => g.bucket === "user/host");
  const userHostMs = userHostGaps.reduce((s, g) => s + g.gapMs, 0);
  // Issue #184 获批口径：子代理执行等待 = 首末调用区间 − 内部推理合计（逐代理求和）。
  const subagentWaitMs = subagents
    .filter((agent) => agent.rollout && agent.rollout.calls.length > 0)
    .reduce((sum, agent) => {
      const calls = agent.rollout.calls;
      const span = calls[calls.length - 1].completedAt - calls[0].startedAt;
      const inference = calls.reduce((s, c) => s + (c.durationMs ?? 0), 0);
      return sum + Math.max(span - inference, 0);
    }, 0);

  lines.push("## 等待分桶（推断）");
  lines.push("");
  lines.push(`- 模型推理合计：${fmtMs(inferenceMs)}`);
  lines.push(`- 子代理执行等待（区间扣除内部推理）：${fmtMs(subagentWaitMs)}，共 ${subagentSpans.length} 个子代理区间`);
  lines.push(`- 疑似用户/宿主等待（间隙 > ${Math.round(gapMs / 1000)}s）：${fmtMs(userHostMs)}，共 ${userHostGaps.length} 段`);
  lines.push("");
  if (userHostGaps.length > 0) {
    lines.push("| 起止 | 时长 |");
    lines.push("|---|---:|");
    for (const gap of userHostGaps) {
      lines.push(`| ${gap.startIso} → ${gap.endIso} | ${fmtMs(gap.gapMs)} |`);
    }
    lines.push("");
  }

  lines.push(`数据源：rollout ${allCalls.length} 条调用（坏行 ${main ? main.badLineCount : 0}），子代理 metadata ${subagents.length} 份，工具产物 ${artifacts.length} 个。`);
  return { markdown: lines.join("\n"), degraded: degradedSources.length > 0 };
}

export function collectReport({ hostDir, session, gapMs = DEFAULT_GAP_MS }) {
  if (!fs.existsSync(hostDir)) {
    throw new Error(`宿主目录不存在：${hostDir}`);
  }
  const rolloutFile = path.join(hostDir, "rollout", `model-io-${session}.jsonl`);
  const main = fs.existsSync(rolloutFile) ? readRollout(rolloutFile) : null;
  const subagents = loadSubagents(hostDir, session).map((agent) => {
    const agentRolloutFile = path.join(hostDir, "rollout", `model-io-${agent.childSessionId}.jsonl`);
    return { ...agent, rollout: fs.existsSync(agentRolloutFile) ? readRollout(agentRolloutFile) : null };
  });
  const artifacts = loadArtifacts(hostDir, session);
  return buildReport({ session, main, subagents, artifacts, gapMs });
}

export function main(argv) {
  const args = argv.slice(2);
  const readArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : null;
  };
  const hostDir = readArg("--host-dir") ?? DEFAULT_HOST_DIR();
  const gapMs = Number(readArg("--gap-ms") ?? DEFAULT_GAP_MS);
  let session = readArg("--session");
  if (!session) {
    const sessions = listSessions(hostDir);
    if (sessions.length === 0) {
      process.stderr.write(`未在 ${path.join(hostDir, "rollout")} 找到任何主会话记录。\n`);
      process.exit(1);
    }
    session = sessions[0].session;
  }
  if (!fs.existsSync(hostDir)) {
    process.stderr.write(`宿主目录不存在：${hostDir}\n`);
    process.exit(1);
  }
  const { markdown } = collectReport({ hostDir, session, gapMs });
  const out = readArg("--out");
  if (out) fs.writeFileSync(out, markdown, "utf8");
  else process.stdout.write(markdown + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main(process.argv);
}
