---
status: approved
version: 1
created_at: 2026-12-12T20:26:24+08:00
updated_at: 2026-12-12T20:33:16+08:00
recorded_timezone: Asia/Shanghai
---

# 实施与交付

1. v1 批准并获开工授权后，在独立提交记录事件，创建中文 Initiative 和 A/B/C 三张交付单。将编号填入 r1 并用原验证器复核。计划与批准历史随 A 合并。A、B 同一基准启动，B 可读取计划提交，不重复提交计划。工作树责任、合并与清理由 scd-execute 协调。
2. A 修改 skills/scd-project/scripts/validate-project-graph.mjs 与相关 project、execute、next、quickdev、test 的入口或参考，限执行前检查、变更影响、恢复与防漏验。对应 tests/project-graph-validator.test.mjs 及相关契约测试。保持旧 CLI、图结构、生命周期 Hook、批准和独验底线。
3. B 仅在 evals/delivery/ 增加隔离项目场景、夹具、运行说明和 tests/ 下对应交付回归，用现有图接口验证。与 A 独立实现，先合 A，再同步 B 与复验受影响项，遇真实冲突先核对原要求。不得故意破坏真实任务。
4. C 依赖 A、B 关闭。用 evals/delivery/ 内的三组入口和对照测试消费 A、B，复用已安装 CLI 与现有评测辅助逻辑，不修改历史实验。先无模型检查，再用冻结提交运行；将匿名可复算摘要写到 EVALUATION.md，保留脱敏本地证据。若只授权 A、B，C 保持待授权，不调用模型。
5. 每单在独立工作树跑目标反例、直接验证、node --test tests/*.test.mjs、版本、路由、图示、定义、dry、交付协议及 CI。本机沿用 Node 22.22.0，移除 NODE_USE_ENV_PROXY 并记录。无单独编译步骤。真实模型不得进入默认测试或 CI。候选独立新上下文先盲验后对账，核对精确版本后普通合并，再核远端、批准历史、新克隆、本地安装与清理，三本账闭合后关单。共同主干另做 I1，不重复真实模型试次。
6. 已观察到的模型失败必须报告，不作为工具故障掩盖；判定错误、证据失效、缺必需验证、成本边界或新增技术选择暂停相应工作。回退按 PR 逆依赖次序。无新增依赖、产品服务、生产操作、付费升级、第三方测试仓库或第二阶段补测。
