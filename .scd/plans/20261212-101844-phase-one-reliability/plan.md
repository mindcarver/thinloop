---
status: draft
version: 1
created_at: 2026-12-12T10:18:44+08:00
updated_at: 2026-12-12T10:18:44+08:00
recorded_timezone: Asia/Shanghai
---

# 任务索引：第一阶段 · 修正三类误判

## 任务与 Issue

拟建一个中文 Initiative「让评测、DOM 审计与 QuickDev 验收结论可信」，下设三个可单独验收、合并、回退的 Delivery Issue。L2 计划，交付图 r1：

| 节点 | 交付结果 | 验收 | 硬前置 |
| --- | --- | --- | --- |
| A · `eval-reliability` | 区分真实产品问题、交付依赖与表面关键词，保证恢复样本有效且历史可复算 | A1–A4 | 无 |
| B · `dom-names` | 三类易误判的控件名称与浏览器一致 | B1–B3 | 无 |
| C · `quickdev-l0` | 统一独立验收的 L0 边界，不削弱本仓库要求 | C1–C3 | 无 |

三项无相互依赖；建议按 A、B、C 顺序交付，减少共同基线、安装核对和验收资源冲突，不把排程写成依赖。无需额外开发集成模块；三项均须在最终共同主干上独立复验后才能完成 Initiative。建单前均为 PLANNED，批准后按实际 Issue 重新生成并验证交付图。此处只保留方案快照，执行状态和证据以 GitHub Issue 为准。

## 所需文档及版本

同目录六份文件均为 v1：[索引](plan.md) · [需求与验收](requirements.md) · [架构增量](architecture.md) · [体验增量](ux.md) · [实施与交付](implementation.md) · [决策与事件](decisions.md)。交付图和每项契约一起提审；批准须指向这六份文件的同一精确 Git 版本。

## 基线来源

`mindcarver/thinloop` 的 `main`，`d9605d791a77e8bb4efd0268e809b45610b34462`（0.25.0）。沿用现有评测清单、控件审计口径、QuickDev 交付契约和仓库约束，具体来源见 [需求与验收](requirements.md)。不改动既有 Initiative #122 或安装问题 #104。

## 批准与开工事件

仅记录用户选择第一阶段的原话。技术选择、交付图 r1、建单与 A/B/C 开工待确认，见 [决策与事件](decisions.md)。不以计划提交、图校验通过或任务就绪代替批准。
