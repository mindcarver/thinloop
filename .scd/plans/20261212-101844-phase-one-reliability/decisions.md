---
status: approved
version: 1
created_at: 2026-12-12T10:18:44+08:00
updated_at: 2026-12-12T10:27:46+08:00
recorded_timezone: Asia/Shanghai
---

# 决策与事件

## P1-D01 · 选择审计建议的第一阶段

- 事件 ID：P1-D01
- 类型：决策（方向，不是精确计划批准或开工事件）
- 文件及文档版本：当时基线 `AGENTS.md`、`evals/thinloop/manifest.json`、`skills/scd-uiux/scripts/dom-audit.mjs`、`skills/scd-quickdev/SKILL.md`，均为下列 Git 版本。由此形成的本目录 `plan.md`、`requirements.md`、`architecture.md`、`ux.md`、`implementation.md`、`decisions.md` 均为 v1 待审稿。
- 目标 Git SHA：`d9605d791a77e8bb4efd0268e809b45610b34462`（审计基线，不是待审稿提交）
- 用户实际依据：项目深度审计列出分阶段建议后，用户回复「可以进行第一阶段的优化」。
- 任务或 Issue 范围：审计中的评测及恢复样本、DOM 名称、QuickDev L0 三项。尚未建单。
- occurred_at：2026-12-12T10:09:24+08:00
- recorded_at：2026-12-12T10:18:44+08:00

## 未决选择

1. A：新运行使用确定性 v2，旧档默认 v1，显式重评另存，无法判读或缺证不放行；恢复合法性用共享校验及离线损坏对照。
2. B：修正三类名称来源，以真实浏览器无障碍树为参照，不引入新运行时依赖或完整名称算法。
3. C：交付契约作唯一判断表，严格限制 L0 纯文本免调用，保留更严格仓库规则。
4. 确认六份 v1 对应的精确 Git 版本、交付图 r1 及上述三项契约和测试策略；同意建立一个 Initiative 和三张交付单。
5. 是否授权 A、B、C 按建议顺序在各自满足就绪条件后开工并完成普通交付。

后续按真实答复分别追加批准及开工事件，引用已存在的待审提交与文件清单；漏答保持待定。

## P1-D02 · 方案批准

- 事件 ID：P1-D02
- 类型：方案批准
- 文件及文档版本：`.scd/plans/20261212-101844-phase-one-reliability/` 下的 `plan.md` v1、`requirements.md` v1、`architecture.md` v1、`ux.md` v1、`implementation.md` v1、`decisions.md` v1。
- 目标 Git SHA：`be82b960614d358071c5892993d26d949f88bdd1`
- 用户实际依据：展示上述六份 v1、完整 SHA 和交付图 r1 后，上一条明确请求确认本版计划、交付图 r1、同意建单并按 A→B→C 开工；用户直接回复「确认」（m00543）。
- 任务或 Issue 范围：上列第 1–4 项，含三项技术选择、验收场景、交付图 r1 及建立一个 Initiative 和三个 Delivery Issue。
- occurred_at：2026-12-12T10:24:52+08:00
- recorded_at：2026-12-12T10:27:46+08:00

## P1-D03 · 开工授权

- 事件 ID：P1-D03
- 类型：开工授权
- 文件及文档版本：`.scd/plans/20261212-101844-phase-one-reliability/` 下的 `plan.md` v1、`requirements.md` v1、`architecture.md` v1、`ux.md` v1、`implementation.md` v1、`decisions.md` v1。
- 目标 Git SHA：`be82b960614d358071c5892993d26d949f88bdd1`
- 用户实际依据：展示上述六份 v1、完整 SHA 和交付图 r1 后，上一条明确请求确认本版计划、交付图 r1、同意建单并按 A→B→C 开工；用户直接回复「确认」（m00543）。
- 任务或 Issue 范围：上列第 5 项，按 A（eval-reliability）→ B（dom-names）→ C（quickdev-l0）顺序，在各项满足 READY 后分别实施及普通交付，最终主干集成复验。不授权付费评测、版本发布、部署或扩大范围。
- occurred_at：2026-12-12T10:24:52+08:00
- recorded_at：2026-12-12T10:27:46+08:00
