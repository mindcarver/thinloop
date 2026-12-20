---
name: scd-test
description: "按原始要求设计测试、独立验收功能或 PR、核查证据缺口。状态用 scd-next，修改产品或持久测试由获批的 scd-quickdev 交付。"
---

# SCD 测试设计与独立验收

开始执行前必须先读取并遵守[步骤沟通](../scd-quickdev/references/step-communication.md)。

从用户要求、仓库说明、计划与 Issue 固定验收 ID 和精确批准版本，先定预期再观察目标。范围变化核查新批准，不从实现倒推预期。歧义标待决，新产品或相互依赖的产品决定交 scd-discovery。

- [测试设计](references/test-design.md)：写初态、操作、可观察结果、关键反例、适用 NFR 和验证方式。
- [独立验收](references/acceptance-audit.md)：新上下文先盲验后对账，亲验真实入口、差异和五项测试反模式，直接返回逐项证据，不再委派同一验收。结论 `PASS`、`FAIL` 或 `BLOCKED`。仅用户明确批准的非 P0、非高风险门外部不可测项可单项 `WAIVED`。

首验集中收集独立缺陷，复验按差异定范围。

## 风险分层

- `P0` 核心契约、权限、数据一致性、不可逆路径：独立反例，强制独立新上下文子 Agent 复跑，不豁免。
- `P1` 主要业务流程与失败恢复：矩阵与自动化或真实入口。
- `P2` 次要展示/边缘格式：聚焦轻核对，不机械套重型矩阵。

先红后绿 ATDD（Red Mode）：`P0` 新行为和缺陷修复在修改业务代码前跑用例，精准失败在目标断言再实现。编译失败、语法或环境错误不能作证。

单独调用可隔离检查并返回报告。交付由 QuickDev 按[计划](../scd-quickdev/references/planning-contract.md)和[发布契约](../scd-quickdev/references/release-contract.md)执行，复用原计划和 Issue，设计与实测分开写回。
