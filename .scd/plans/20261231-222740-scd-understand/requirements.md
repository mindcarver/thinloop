# 需求与验收场景

- created_at: 2026-12-31T22:27:40+08:00
- updated_at: 2026-12-31T22:27:40+08:00
- version: 1
- status: draft

## 原始要求

用户（2026-12-31 对话）：

1. 「t.co/Z4sMUovCwO 深度分析这个，看是否可以内化成我的开发相关技能」——深度分析已完成：目标是 poteto/how（Lauren Tan，MIT，单 commit，1563 星），一个 Cursor 技能，用三角色分离（探索者/讲解者/批评者）、复杂度自适应路由、反幻觉纪律、六棱镜批判量规与 lead 四桶裁决，回答「X 子系统怎么工作」并可选批判架构。
2. 用户选择路径 A：「A」（进 thinloop 治理体系：新增 scd-understand、路由内核第 11 条路由、fixtures 计数、PR 合并、全平台同步）。

## 结果定义

1. Thinloop 新增第 17 个技能 `scd-understand`：只读讲解子系统/特性/流程如何工作；复杂问题拆 2–4 个并行探索角度再合成；显式请求时执行多批评者架构批判（六棱镜量规 + 主导四桶裁决）。内容为 poteto/how 的中文重写与 DSH/thinloop 环境适配（subagent 工具、模型路由多样性降级、只读纪律、与 scd-knowledge 的显式交接），保留其核心设计精髓：三角色分离、复杂度自适应、反幻觉（读代码不猜、诚实缺口）、读者导向输出五段式、空批判合法。
2. 路由内核 config/routing-kernel.json 新增第 2 位路由 understand（Next 之后），sync 脚本校验从「十条路由/16 技能」更新为「十一条路由/17 技能」，四个生成表面（AGENTS.md、README.md、docs/workflow-and-state.md、.codex-plugin/plugin.json defaultPrompt）再生成。
3. 全部硬编码计数与清单同步（scd-agents-rules 块规则：tests/fixtures/zcode/*.json 的 skillCount 等），版本 0.27.0 → 0.28.0（11 个版本表面），新增 release doc。
4. 交付走完整 QuickDev 通道：中文 Issue → 分支实施 → 测试 → PR → 独立新上下文验收子代理 → 合并 main → 本机安装核对 → 关单。

## 范围内

- skills/scd-understand/（SKILL.md、agents/openai.yaml、references/explorer-prompt.md、explainer-prompt.md、critic-prompt.md、critique-rubric.md，全部中文）。
- config/routing-kernel.json、scripts/sync-routing-kernel.mjs 及 4 个生成表面。
- 7 个测试文件的断言更新 + tests/fixtures/zcode/{array,envelope}.json skillCount。
- config/platform-capabilities.json、README.md（含新能力卡与流程图引用）、docs/installation.md、docs/verification.md、docs/workflow-and-state.md、EVALUATION.md、.dsh-plugin/README.md 的十六→十七计数。
- scripts/generate-readme-diagrams.mjs 新增 understand 流程定义 + 生成 assets/flows/scd-understand.svg；新增 assets/retro-understand.svg 图标。
- evals/thinloop/manifest.json skills 数组；7 个插件/marketplace 版本文件 0.28.0；docs/releases/v0.28.0.md。
- GitHub Issue、分支、PR、独立验收、合并、本机 ZCode/Claude Code/Codex 安装核对、关单。

## 范围外

- 不改动其他 16 个技能的行为、契约文本与文件（除 scd-quickdev 无需改动；docs/workflow-and-state.md 仅追加一行 Understand 契约链接）。
- 不执行平台裁撤（用户 2026-12-15 决定移除 Pi/CodeWhale/Reasonix/WorkBuddy/Antigravity 属独立任务，本交付只按当前仓库现实同步全部平台的计数文案）。
- 不引入运行时校验器、Schema 检查脚本、新依赖或 Hook（planning-contract 末条约束）。
- 不改动 .github/workflows、hooks/、evals runner 逻辑。
- 不在 ~/.dsh/skills 等安装目录直接写入（合并后按 Thinloop Delivery Default 用原生方式刷新安装并核对）。

## 验收场景

沿用仓库既有确定性测试作为主要验证面；A1 为关键行为（共享路由契约），按 P0 先红后绿。

| 验收 ID | 风险级别 | 要求及来源 | 起始状态与操作 | 预期结果 | 必须识别的错误 | 验证方式 |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | P0 | 本计划结果定义 2；scd-agents-rules 规则 | 先更新 tests/routing-kernel.test.mjs 期望（11 路由/17 技能/含 scd-understand），在改动 routing-kernel.json 前运行 | 测试先在目标断言精准失败（10 路由/16 技能）；实现后转绿；node scripts/sync-routing-kernel.mjs --check 通过（4 表面零漂移） | 漏改 sync 脚本 routeIds 或 16→17 计数导致 loadRoutingKernel 抛错；生成表面漂移未再生成 | 先红后绿 ATDD + node --test tests/routing-kernel.test.mjs + sync --check + 独立复跑 |
| A2 | P1 | 结果定义 1（中文载荷契约） | 新增 6 个中文载荷文件后运行 chinese-skill-payload 测试 | 17 个 SKILL.md 描述、16 份 agents/openai.yaml 三字段、103 个载荷文件全部含汉字 | references 写成英文原文直贴导致 han 断言失败；文件数漏算 | node --test tests/chinese-skill-payload.test.mjs |
| A3 | P1 | scd-agents-rules 块规则（Issue #157 教训） | fixtures skillCount 16→17 后运行 platform-capabilities 测试 | expectedSkills 含 scd-understand 且长度 17；zcode 两份 fixtures skillCount 17；变更器用例（skillCount=1）仍 FAIL | 只改通用枚举测试漏改 fixtures → runtime-skills 比对失败 | node --test tests/platform-capabilities.test.mjs |
| A4 | P1 | 结果定义 3（README 产品面） | README 更新后运行 readme-product-surface 与 agents-rules-contract 测试 | 「完整十七 Skill 目录」标题；三层能力含 scd-understand 链接（Next 后）；目录卡 17 · SCD Understand；17 张技能流程图存在且被 README 引用 | 目录卡或三层链接漏加 → skillLinks 与 expectedSkills 不匹配；标题漏改 → 标题断言失败 | node --test tests/readme-product-surface.test.mjs tests/agents-rules-contract.test.mjs |
| A5 | P1 | 结果定义 3（流程图契约） | 生成器新增 understand 条目并重生成 SVG 后运行 readme-diagrams 测试 | --check 可复现（退出 0）；slugs 含 understand；diagramTitles/evidence 证据短语可追溯到 scd-understand/SKILL.md 实际文本 | 手写 SVG 与生成器不同步 → --check 非 0；evidence 短语与 SKILL.md 文本不符 | node --test tests/readme-diagrams.test.mjs + 生成器 --check |
| A6 | P1 | 结果定义 3（版本面） | 7 个版本文件 + README + docs/installation.md 升级注记 + release doc 全部 0.28.0 后运行版本核对 | check-version PASS version 0.28.0: 11 surfaces；plugin-compatibility 各 manifest 版本一致且既有描述断言不被破坏 | 任一 manifest 漏改 → checker FAIL；描述误删既有短语 → 兼容测试失败 | node scripts/check-version.mjs + node --test tests/release-workflow.test.mjs tests/plugin-compatibility.test.mjs tests/opencode-compatibility.test.mjs |
| A7 | P1 | QuickDev 验证义务 | 全量测试套件（env -u NODE_USE_ENV_PROXY 运行，规避已记录的 UNDICI stderr 环境噪声） | 全部通过；如出现失败先区分本变更回归 vs 基线环境问题（基线问题须用 git show <base>:<path> 取证，不得在工作区测量基线） | 把基线环境失败误归因本变更或反向掩盖回归 | node --test tests/ 全量 + 失败归因记录 |
| A8 | P1 | 发布契约强制独立验收 | PR 创建后委派一个新上下文子代理执行 scd-test 验收模式（先盲验后对账） | 独立结论 PASS/FAIL/BLOCKED 附逐项证据：核对原始要求（内化 poteto/how）与实际 diff、技能内容保留设计精髓、A1–A6 断言真实通过、验收后才合并 | 实施者自述代替独立验收；验收者只读摘要不读 diff/不跑测试 | 独立子代理亲读批准依据、精确版本与差异并复跑关键断言 |

## 验证命令汇总

```bash
env -u NODE_USE_ENV_PROXY node --test tests/
node scripts/sync-routing-kernel.mjs --check
node scripts/generate-readme-diagrams.mjs --check
node scripts/check-version.mjs --tag v0.28.0 --require-release-notes
```
