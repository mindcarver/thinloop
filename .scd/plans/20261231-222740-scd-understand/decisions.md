# 决策与事件

- created_at: 2026-12-31T22:27:40+08:00
- updated_at: 2027-01-01T09:54:08+08:00
- version: 3
- status: approved

## 决策记录

| # | 决策 | 依据 | 时间 |
| --- | --- | --- | --- |
| D1 | 技能命名 scd-understand | 用户批准路径 A 时方案已用此名；与 scd-next（只读导航）形成只读兄弟技能 | 2026-12-31T22:20+08:00（用户选择 A） |
| D2 | 路由插入第 2 位（Next 之后），新增第 11 条规范路由 id "understand" | 讲解型问题与状态导航同为高频只读请求；挂现有路由（如条件设计）语义不符；路由位置属方案确认项，待用户批准 | 2026-12-31T22:27:40+08:00 |
| D3 | 版本 0.27.0 → 0.28.0（minor） | 新能力新增沿用 ui-polish 加入时的 minor 先例（v0.18.0）；11 个版本表面 + release doc 由 check-version 强制 | 2026-12-31T22:27:40+08:00 |
| D4 | 批判模式默认内置于技能，仅显式触发；批判者 1–3 名自适应 | poteto/how 原设计 explain 默认、critique 显式；3 名固定开销偏高，按范围自适应 | 2026-12-31T22:27:40+08:00 |
| D5 | 模型多样性降级：授权多路由异构分配；单路由时批评者按主责棱镜分工（A 抽象+复杂度、B 数据模型+边界、C 演进+一致性） | 当前环境仅 aicodewith/deepseek-flash 一条授权路由；poteto 原版硬编码三模型不可移植（其 issue #4 同样诉求） | 2026-12-31T22:27:40+08:00 |
| D6 | 插件/marketplace 描述短语不改动，仅升版本 | d90cc4e（scd-interview 加入）先例：marketplace 仅 version 变更；plugin-compatibility 既有描述断言不破坏 | 2026-12-31T22:27:40+08:00 |
| D7 | 能力卡图标自绘 assets/retro-understand.svg（沿用 retro 家族风格） | 目录卡需要图标；retro-interview.svg/retro-reengineering.svg 已有手绘 SVG 先例 | 2026-12-31T22:27:40+08:00 |
| D8 | 流程图 evidence 短语从 SKILL.md 真实文本提取，SKILL.md 先行撰写 | readme-diagrams 测试要求 stage 摘要可追溯到权威技能工作流 | 2026-12-31T22:27:40+08:00 |
| D9 | 平台裁撤（Pi/CodeWhale/Reasonix/WorkBuddy/Antigravity）不在本交付范围 | 用户 2026-12-15 决定属独立任务；本交付按当前仓库现实同步全部平台计数 | 2026-12-31T22:27:40+08:00 |

## 事件记录

### EVT-1 方案批准 + 开工授权（同时授予）

- id: EVT-1
- 类型: 方案批准与开工授权
- 文件/版本: .scd/plans/20261231-222740-scd-understand/（plan.md、requirements.md、implementation.md、decisions.md）v1
- 目标 Git SHA: 5248a71（feat/scd-understand，计划提交，含完整文件清单）
- 用户实际确认依据: 用户在对话中回复原文「确认本方案并实施」（无消息 ID 可用，保存原文与上下文：紧接方案确认展示消息，覆盖 D1–D9 全部具体选择）
- occurred_at: 2027-01-01T09:10:13+08:00（用户消息到达时间，消息内时间戳）
- recorded_at: 2027-01-01T09:11:16+08:00
- 开工范围: 本 Issue 全序列——建单 → 实施（技能本体 + 路由内核 + 机械面）→ 验证（A1–A7）→ PR → 独立新上下文验收（A8）→ 合并 main → 本机 ZCode/Claude Code/Codex 原生刷新核对 → 三本账闭合关单
- 备注: 本事件提交于后续提交，引用此前已存在的 5248a71，不自引用。

### EVT-2 门禁放宽签字 CS-1（发布契约「放宽门禁须 countersign」）

- id: EVT-2
- 类型: 门禁放宽签字
- 变更内容: `tests/engineering-practice-contract.test.mjs` 的 SKILL.md 总量阈值 88_000 → 93_000（按该测试自身密度公式 82,000/15 ≈ 5,466 B × 17 ≈ 92.9K 向上取整；实测总量 92,388 B、密度约 5,434.6 B/技能，低于 5,466 密度上限；先例 v0.25.0 加第 16 技能时同样按公式上调）
- 用户实际确认依据: 用户在对话中针对 CS-1 签字请求（请求完整列出变更、公式先例、实测密度、不可行替代与「owner 不能自签」依据）回复原文「同意」
- occurred_at: 2027-01-01T09:53:48+08:00（用户消息到达时间）
- recorded_at: 2027-01-01T09:54:08+08:00
- 关联: Issue #240 完成审计 CS-1 条目及同时间 Issue 评论；实施者为受益方不自签，本签字来自根授权方（用户）
