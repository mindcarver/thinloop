# 决策与事件

- created_at: 2026-12-31T22:27:40+08:00
- updated_at: 2026-12-31T22:27:40+08:00
- version: 1
- status: draft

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

（批准与开工授权事件在用户确认后追加，引用本文件先前提交 SHA，不自引用。）
