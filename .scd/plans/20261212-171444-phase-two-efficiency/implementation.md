---
status: approved
version: 1
created_at: 2026-12-12T17:14:44+08:00
updated_at: 2026-12-12T17:16:38+08:00
recorded_timezone: Asia/Shanghai
---

# 实施与交付

1. 获批后另提交批准和开工事件，创建中文 Initiative 与 A、B 两单并重验 r1。按当前 READY 逐项进入独立 QuickDev 工作树，计划历史随 A 普通合并。
2. A 修改 evals/compact/ 的定义、运行与报告逻辑、README 及 tests/compact-eval.test.mjs，先检验 A1–A3，再冻结测量工具。无模型演练与历史结果兼容检查单列。A 提供可执行基准，实际对照样本在 B 同期采集，减少跨时段偏差。
3. B 修改 skills/scd-quickdev/SKILL.md 和 references/ 下的 planning-contract、evidence-contract、release-contract，按需同步 skills/scd-test/references/acceptance-audit.md、skills/scd-execute/SKILL.md 的委派说明和对应 tests/*-contract.test.mjs。沿用现有 L0/L1/L2 和独验判断表。用 A 对照，EVALUATION.md 留下可复算结果。仅报告更新时校验受测技能与最终提交一致。
4. 逐单核对 diff、版本与路由、聚焦测试、全量 Node 测试、评测定义、dry 和隔离交付协议，按仓库 CI 复查。无单独编译步骤。对照归档采用完整历史和 git archive 导出树，记录 Node 与代理环境。逐单新上下文先盲验后对账，PR 用 Refs，检查与独验通过才普通合并。按 AGENTS.md 核验主干、批准历史可达、客户端安装和清理，三本账闭合后关单。
5. I1 对最终 main 复验共同结果。保留每个原始失败记录。关键行为回退、没有可信配对或必需独验缺失时停在相应门。目标未达如实报告，不把未达标写成达标。若成本上升或无可证明的效率改善，先诊断，保留 A，暂缓合并 B。超预算、新技术选择或实质变更另行确认。可按 PR 独立回退，撤销工具前先处理依赖。
