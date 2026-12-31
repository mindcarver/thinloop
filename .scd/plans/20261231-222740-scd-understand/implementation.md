# 实施计划

- created_at: 2026-12-31T22:27:40+08:00
- updated_at: 2026-12-31T22:27:40+08:00
- version: 1
- status: draft

## 技能内容设计（scd-understand）

SKILL.md（中文，house 风格：开头链接步骤沟通与计划确认契约，声明只读不建计划）：

- 两模式：**讲解**（默认）与**批判**（仅用户显式要求架构问题/改进时触发，先讲解后批判）。
- 复杂度判定：简单（单模块/窄问题）单次探索直答；复杂（跨文件/跨服务子系统）拆 2–4 个互不重叠的探索角度并行；拿不准走简单路径，讲解者撞墙再补探索者。
- 探索者（references/explorer-prompt.md）：收集事实不写散文；五步法（找入口→追调用链→映射关键抽象→找边界→找非显然）；输出结构（发现的组件/执行流程/读过的文件/边界/非显然事项/开放问题）；「读代码，别从文件名猜」「说不确定优于编造」。
- 讲解者（references/explainer-prompt.md）：合成探索发现、矛盾自己读代码裁决；输出五段（总览/关键概念/工作原理/文件地图/坑点）；散文优先、引用具体文件与函数、必要时 mermaid；文风具体（组件+方法名级引用）、复杂解释为什么、简单不注水、诚实呈现开放问题。
- 批评者（references/critic-prompt.md）：讲解当地图但必须自读代码形成判断；发现四要素（严重度 structural/concern/observation + 组件 + 发现 + 证据 + 影响）；禁止行级评审、无证据重写建议、空泛「加抽象」、把故意权衡当问题；空批判是合法结果。
- 批判量规（references/critique-rubric.md）：六棱镜——抽象适配（过度=不足同罪）、数据模型（类型诚实/阻抗失配）、边界纪律（入口校验/可隔离测试）、演进就绪（下一可能需求改一个文件还是全部；bolted-on vs integrated）、复杂度与价值（本质 vs 意外复杂度）、一致性（未解释的不一致才是负担）。
- 主导裁决：Act on / Consider / Noted / Dismissed 四桶，主导是有立场的 pragmatic lead 而非聚合器；讲解在前独立成篇。
- DSH/thinloop 适配：探索者与批评者用 subagent 独立上下文派发；模型多样性降级——授权多条模型路由时异构分配，仅一条时给每位批评者分配不同主责棱镜（A 抽象适配+复杂度、B 数据模型+边界纪律、C 演进就绪+一致性）；批判者 1–3 名按范围自适应；全程只读（只用 read/grep/glob 类工具，不写文件、不建 Issue/PR）；产物默认进对话，用户要求沉淀时显式交接 scd-knowledge（不自动写文件）。

## 受影响文件清单

### 新增（8）

| 文件 | 内容 |
| --- | --- |
| skills/scd-understand/SKILL.md | 技能主体（上述设计） |
| skills/scd-understand/agents/openai.yaml | display_name/short_description/default_prompt（中文） |
| skills/scd-understand/references/explorer-prompt.md | 探索者提示词模板（中文） |
| skills/scd-understand/references/explainer-prompt.md | 讲解者提示词模板（中文） |
| skills/scd-understand/references/critic-prompt.md | 批评者提示词模板（中文） |
| skills/scd-understand/references/critique-rubric.md | 六棱镜批判量规（中文） |
| assets/retro-understand.svg | 复古能力卡图标（沿用 retro 家族风格与配色） |
| docs/releases/v0.28.0.md | 发布说明（含「保留 17 项技能」） |

（assets/flows/scd-understand.svg 由生成器产出，不计手写。）

### 修改（约 26）

| 文件 | 变更 |
| --- | --- |
| config/routing-kernel.json | 第 2 位插入 understand 路由（label/markdown/prompt/skills） |
| scripts/sync-routing-kernel.mjs | routeIds 插入 "understand"、16→17、错误文案 ten→eleven |
| AGENTS.md / README.md / docs/workflow-and-state.md / .codex-plugin/plugin.json | sync 再生成（路由块重编号 + defaultPrompt） |
| scripts/generate-readme-diagrams.mjs | skillFlows 追加 understand 条目（index "17"） |
| config/platform-capabilities.json | 13 处「十六个」→「十七个」 |
| README.md | kbd v0.28.0；十六→十七（4 处文案+标题）；三层能力核心交付行加 Understand 链接；目录表新增 17 · SCD Understand 卡；SKILL FLOWS 段新增图引用 |
| tests/routing-kernel.test.mjs | 路由 10→11、技能 16→17 |
| tests/chinese-skill-payload.test.mjs | 97→103、16/15→17/16、测试标题计数 |
| tests/platform-capabilities.test.mjs | expectedSkills += scd-understand、length 16→17 |
| tests/opencode-compatibility.test.mjs | expectedSkills += scd-understand |
| tests/plugin-compatibility.test.mjs | expectedSkills += scd-understand |
| tests/readme-diagrams.test.mjs | slugs += understand、标题计数、diagramTitles+evidence |
| tests/readme-product-surface.test.mjs | 目录标题十六→十七（2 处）、层链接数组插入、expectedSkills.length 16→17、标题计数 |
| tests/agents-rules-contract.test.mjs | 目录标题正则十六→十七 |
| tests/fixtures/zcode/array.json、envelope.json | skillCount 16→17 |
| evals/thinloop/manifest.json | thinloop 条件 skills += scd-understand |
| docs/installation.md | 十六→十七（约 13 处）+ PowerShell/bash 技能数组 + v0.28.0 升级注记 |
| docs/verification.md | 十六→十七（约 10 处） |
| docs/workflow-and-state.md | 十六→十七 + 契约列表追加 Understand 批判量规链接 |
| EVALUATION.md | 2 处十六→十七 |
| .dsh-plugin/README.md | 十六→十七 |
| .claude-plugin/plugin.json、.claude-plugin/marketplace.json、.codebuddy-plugin/plugin.json、.codebuddy-plugin/marketplace.json、.codex-plugin/plugin.json、.zcode-plugin/plugin.json、marketplace.json | 版本 0.27.0→0.28.0（沿用 d90cc4e 先例：仅版本，描述短语不动） |

## 实施顺序

1. **Red Mode（A1）**：先改 tests/routing-kernel.test.mjs 期望（11 路由/17 技能）→ 运行 → 记录精准失败证据。
2. 技能本体：skills/scd-understand/ 6 文件（先写 SKILL.md 保证 evidence 短语可追溯，再写 4 references 与 openai.yaml）。
3. 路由：config/routing-kernel.json + scripts/sync-routing-kernel.mjs → node scripts/sync-routing-kernel.mjs 再生成 4 表面 → A1 转绿。
4. 测试断言：其余 6 个测试文件 + 2 份 fixtures + evals manifest。
5. 流程图与图标：生成器加条目 → 运行生成 assets/flows/scd-understand.svg → 手绘 assets/retro-understand.svg。
6. README 手工区：三层链接、目录卡、流程图引用、计数文案、kbd 版本。
7. 文档计数与版本：platform-capabilities、installation、verification、workflow-and-state、EVALUATION、.dsh-plugin、7 个版本文件、release doc。
8. 全量验证（A2–A7）：env -u NODE_USE_ENV_PROXY node --test tests/ + sync --check + diagrams --check + check-version。
9. 交付：中文 Issue（引用本计划 SHA 与批准事件）→ 分支重命名 feat/<issue>-scd-understand → 提交推送 → PR（Refs，不自动关单）→ 委派独立验收子代理（A8，kickoff 首行读 operator-contract.md）→ PASS 后合并 → 同步本地 main → 本机 ZCode/Claude Code/Codex 安装核对（原生刷新）→ 三本账闭合 → 关单 → 清理分支。

## 风险与缓解

- **漏改硬编码计数**（#157 教训）：本清单已逐一核对当前全部「十六」出现点与计数断言；A3/A4 直接覆盖 fixtures 与 README 面。
- **测试基线噪声**（mem0 2026-12-30 记录：NODE_USE_ENV_PROXY 致 6–7 项环境失败）：验证命令统一 env -u NODE_USE_ENV_PROXY；如仍有失败，按 scd-agents-rules 规则用 git show <base>:<path> 导出基准实跑取证后再归因。
- **routing-kernel.json 20 行上限**：当前 15 行，+1 路由后 16 行，满足。
- **流程图 evidence 可追溯性**：SKILL.md 先行撰写，evidence 正则直接取自其真实短语。
- **合并冲突**：main 干净且与远端同步，无并行任务。

## 交付边界

普通 Merge 仓库：合并后核对获批 SHA 为默认分支祖先；本计划与批准事件随分支进入 main。高风险门：无（不涉权限/支付/部署/密钥/生产数据）。合并策略遵守仓库保护规则，PR 引用 Issue（Refs），验收 PASS 后方合并。
