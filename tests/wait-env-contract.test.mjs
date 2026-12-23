import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("scd-execute 定义五类等待并逐一映射 E1 报告口径（A1）", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  assert.match(skill, /## 等待分类与禁令/);
  for (const category of ["宿主消息排队", "子智能体执行等待", "模型推理等待", "外部命令等待", "用户审批等待"]) {
    assert.match(skill, new RegExp(category));
  }
  // 每一类都必须给出 E1 口径（混合桶需声明人工区分或后续增强）。
  assert.match(skill, /task-time-report\.mjs --session <sid>/);
  assert.match(skill, /「子代理执行等待」（区间扣除内部推理，推断值）/);
  assert.match(skill, /「模型推理合计」/);
  const mixedBucketRows = skill.match(/并入「user\/host 等待」混合桶/g) ?? [];
  assert.equal(mixedBucketRows.length, 3, "宿主排队/外部命令/用户审批三类应声明并入混合桶");
});

test("scd-execute 禁止固定长时间无条件 sleep 并给条件等待替代（A1）", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  assert.match(skill, /禁止固定长时间无条件 `sleep`/);
  assert.match(skill, /带截止时间的条件等待/);
  assert.match(skill, /冲突时以更严者为准/);
});

test("环境预检契约含懒检查、复用、探针双核对与已知失败模式（A2）", () => {
  const doc = read("skills/scd-quickdev/references/environment-preflight.md");
  assert.match(doc, /首次在某个工作环境（机器 \+ 检出目录 \+ 宿主）开工时才读取本文件/);
  assert.match(doc, /派发类型名（profileId）与实际模型（modelSelection）两处/);
  assert.match(doc, /不以定义文件自述为准/);
  for (const pitfall of ["定义目录错误", "缺思考档位", "每轮开始重读定义"]) {
    assert.match(doc, new RegExp(pitfall));
  }
  assert.match(doc, /30–60 秒/);
  assert.match(doc, /影响则 `BLOCKED` 并写明缺什么/);
});

test("重复检查机械识别仅设计不强制实现（A2）", () => {
  const doc = read("skills/scd-quickdev/references/environment-preflight.md");
  assert.match(doc, /## 重复工程检查的机械识别（设计，不强制实现）/);
  assert.match(doc, /后续增强/);
  assert.match(doc, /不凭单一记录放行/);
});

test("环境预检按需加载：engineering-practice 入口链接与两项字节预算达标（A2/A4）", () => {
  const practice = read("skills/scd-quickdev/references/engineering-practice.md");
  assert.match(practice, /首次在新的工作环境（机器\/检出\/宿主）开工，先读\[环境预检\]\(environment-preflight\.md\)/);
  const entry = read("skills/scd-quickdev/SKILL.md");
  // Byte gates match the CI (LF checkout): normalize CRLF before counting.
  assert.ok(Buffer.byteLength(entry.replace(/\r\n/g, "\n")) < 8_000, "entry remains a concise router plus essential gates");
  const common = [
    "scd-quickdev/SKILL.md",
    "scd-quickdev/references/step-communication.md",
    "scd-quickdev/references/engineering-practice.md",
    "scd-test/SKILL.md",
  ];
  const files = [...common, ...common, "scd-quickdev/references/continuity-contract.md"];
  const bytes = files.reduce((sum, file) => sum + Buffer.byteLength(read("skills/" + file).replace(/\r\n/g, "\n")), 0);
  assert.ok(bytes <= 29_910, `two-stage material: ${bytes} bytes exceeds 29,910`);
});

test("交接接线耗时报告且数据缺失不阻塞（A2/A3）", () => {
  const release = read("skills/scd-quickdev/references/release-contract.md");
  assert.match(release, /交接报告在宿主耗时数据可用时附 `node scripts\/task-time-report\.mjs --session <sid>` 报告要点/);
  assert.match(release, /数据缺失不阻塞交付，不补造数字/);
});

test("新增等待规则不与 #180/#182 已落规则冲突：既有不变量保留（A4）", () => {
  const quickdev = read("skills/scd-quickdev/SKILL.md");
  const execute = read("skills/scd-execute/SKILL.md");
  const evidence = read("skills/scd-quickdev/references/evidence-contract.md");
  // #180 等待纪律原文仍在 quickdev。
  assert.match(quickdev, /超时不重复委派、不短轮询/);
  assert.match(quickdev, /优先等完成通知/);
  // #182 资源并发与续接原文仍在 execute。
  assert.match(execute, /先查原进程与已完成证据，健康则续接/);
  assert.match(execute, /已批准的低风险修订可合并派发/);
  // #182 增量复验在 evidence-contract 保留。
  assert.match(evidence, /复用一次结果覆盖的各项/);
});
