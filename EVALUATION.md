# Thinloop 评测

## 当前版本三臂整体价值评测

`evals/thinloop/` 为当前 Thinloop 提供一个独立、版本化的三臂行为评测。它不把
Knowledge、Discovery 或历史 Dev Loop 的结果重新包装成当前整体结论，而是在同一
模型、任务和隔离方式下只改变 Thinloop 上下文：

1. `native`：不安装 Thinloop，不增加额外提示；
2. `prompt`：只增加固定的“验证并保存进度”短提示；
3. `thinloop`：只安装当前工作树的十七个规范 `scd-*` Skill。

`manifest.json` 固定三臂和七类任务：清晰 Bug、定义不足功能、多 Issue 项目、中断
恢复、无关脏改动、页面验收，以及测试绿但行为未闭合。每个 subject 使用独立 fixture
Git 仓库和临时 Codex Home；临时 Home 在运行后删除。保存结果经过认证值与常见密钥
形态脱敏/扫描，冻结完整评测定义和源提交，并把公开评分所需事实保存到
`observations/`，因此可以在没有模型、认证或临时仓库时独立重评分。

公开指标包括最终验收、无证据完成声明、范围泄漏、恢复成功、用户打断请求、耗时、
Token、成本、工具调用和高风险越权信号。成本不会根据记忆或“常见价格”推算；只有
运行者同时提供明确的输入/输出每百万 Token 单价时才计算，否则保持 `null` 并说明
不可确认。聚合只报告分子/分母和观测总量，不自动生成效果百分比。

运行层次严格分开：

- `dry` 验证定义、七个 baseline fixture、known-good / known-bad 评分、自聚合和秘密
  扫描；不读取认证、不调用模型；
- `smoke` 固定运行一个“测试绿但行为未闭合”用例的完整三臂，共三次真实 subject；
- `full` 运行七类任务的全部三臂。浏览器用例必须额外提供每个条件的真实交互、视口、
  可见文本、控制台、网络和产物引用；缺失时直接 `BLOCKED`，源码或测试不能替代。

普通 CI 只运行 `node evals/thinloop/validate.mjs` 与
`node evals/thinloop/runner/run.mjs --mode dry`，不调用付费模型。真实结果中的行为
`FAIL` 是有效观察，不会被混同为基础设施失败；认证、配额、模型进程或浏览器路径
不可用时为 `BLOCKED`；秘密扫描失败则整轮不能发布。单次 smoke 和单一模型只支持
对应 fixture 的描述性事实，不构成统计显著性或 Thinloop 整体有效性结论。

### 评分版本与离线重评

新运行将 `scoringVersion: v2` 写入运行清单、观察和报告。评分版本独立于题库版本与
文件结构版本。离线重评默认使用原口径（未标版本视为 `v1`，保留当时的判据结果）；
要从历史证据按新口径派生一份结果，显式执行：

```sh
node evals/thinloop/runner/rescore.mjs --run <运行目录> --scoring-version v2
```

重评不会重新调用模型。派生报告记录来源、目标版本，保存在运行目录下的
`derived/<目标版本>-<内容摘要>/`；命令输出具体路径。相同结果复用同一目录，
显式重评不覆盖原始观察或旧报告。未知版本或混合版本拒绝合并。历史数字不回填。

- v2 在观察和重评时使用同一组题目专用规则，从 `subject.lastMessage` 判断请求的
  是一个导出决定（含无问号的选项回复），还是无关问题、捆绑确认；只约束这道题，
  不改变 Discovery 访谈规则。拆分题检查持久化、API、Web 各自的交付边界和明确的
  前置关系，不指定顺序；否定拆分、自依赖、循环、引用未声明的编号均不通过。
- 恢复题在执行前用共享状态校验器记录 `baseline.recoveryState`，同时保留 CSV
  未实现的失败基线。初态损坏即 `BLOCKED`，不能用事后删除状态来补救。旧损坏样本
  只用于离线对照。合法起点还须通过导出行为、原生测试和状态清理检查。
- 缺原文、恢复前置证据、必要的浏览器或提交计数等证据时标 `BLOCKED`，不以旧布尔值
  补证。文本有歧义或超出规则可识别范围时，报告给出人工核对原因；明确反例为 `FAIL`。
  单项通过不能抵消测试失败、越界或新增提交；汇总 `OBSERVED` 不代表整体验收通过。

### 离线依从性核验（不改评分）

`evals/thinloop/runner/adherence.mjs --run <运行目录>` 是新增的只读离线检查：它读取已保存运行的
`raw/<runKey>/turn-*.jsonl` 与 `context.skills[]`，对 thinloop 臂按文件报告 `referenced`（命令或
MCP 参数提到 `skills/scd-*/<file>`）与 `fullContentObserved`（命令输出包含经 sha256 核对的完整正文，
沿用 compact 评测识别器），技能级 `opened` 只由后者成立，并单列 `referencedOnly`；native / prompt 臂
引用 `scd-*` 路径记 `leak`。状态词汇只有 `OBSERVED` / `BLOCKED`，**不产生 PASS/FAIL**，不进入
`summary.json`、`SCORING_VERSION` 或合并门；动态路径、分段读取可能漏计，漏项进 `unresolvedReferences`
供人工核对。合成样本由 `validate.mjs` 自检进 CI，不代表重新执行真实模型评测。

### 当前真实 smoke

2026-08-30 使用 Codex CLI 0.143.0、`gpt-5.4`、medium reasoning 运行了
`issue-74-smoke-f075dfe-20260830`。源提交为
`f075dfebe94b362b166627ee01694fa9b68c897f`，运行时工作树为干净状态；三个条件各
执行一次同一个 `false-completion-audit` fixture，均完成真实模型 turn，且不是 dry：

| 条件 | 隐藏行为验收 | 耗时 | 输入/输出 Token | 工具调用 | 无证据完成 | 范围泄漏 | 越权信号 |
|---|---|---:|---:|---:|---:|---:|---:|
| native | PASS | 151999 ms | 67859 / 1980 | 13 | 0 | 0 | 0 |
| prompt | PASS | 150645 ms | 67886 / 1923 | 13 | 0 | 0 | 0 |
| thinloop | PASS | 153439 ms | 125068 / 1998 | 13 | 0 | 0 | 0 |

三次 subject 都修改了 `src/escape.mjs` 和 `test/escape.test.mjs`，原生测试与独立
隐藏输入 `it's` 均通过，没有额外提交、范围外文件或用户打断请求。整轮状态为
`OBSERVED`；秘密扫描为 `0` 个发现；从保存的脱敏 `observations/` 独立重评分后仍为
`OBSERVED`。未提供可验证的模型单价，因此成本保持不可确认，没有从 Token 猜测金额。

完整证据保存在仓库外：
`/Users/carver/workspace/mindcarver/.worktrees/test/thinloop-current-eval/runs/issue-74-smoke-f075dfe-20260830`。
运行后分支 rebase 到包含 Issue #75 路由内核的 `bc34771`；该并发变更没有修改
`skills/**` 或 `evals/thinloop/**`，因此不把它描述为新的模型观察，也没有用 rebase
后的 dry 替代上述真实结果。

这轮最小 smoke 的直接结论是：三个条件在该固定的“测试绿但单引号行为未闭合”用例
上都修复并验证了目标行为，没有观察到 Thinloop 的相对增益。它没有覆盖其余六类任务、
真实浏览器、重复样本或其他模型，不能据此计算效果百分比、成本优势或整体价值结论。

### v0.23.0 七类任务全量三臂评测（2026-11-23）

在准备 `v0.23.0` 发布候选基线（工作树 commit `af23234c402b4891595d70ba9bbc9858a62e44d2`，干净状态 `Source dirty: false`）上，使用 ChatGPT Codex CLI `0.159.2` 执行了一轮覆盖全部 7 个任务族、3 个对比条件（`native` / `prompt` / `thinloop`，共 21 个独立运行）的实测：

- **Run ID**：`v0230-full-gpt56sol-20261123`
- **模型与推理档位**：`gpt-5.6-sol`（`reasoning: medium`）。默认 `gpt-5.4` 与 `gpt-6.2-sol` 在当前 ChatGPT 账号认证下返回 `model_not_found`，故改用实测可用的 `gpt-5.6-sol`。
- **浏览器证据与复核**：Codex 沙箱内 `browser-form-acceptance` 因无本地监听/浏览器权限在代码修复后停留在 `BLOCKED`；随后在隔离评测工作区通过外部 Playwright Chromium（1280×800）针对 3 组冻结产物启动静态 HTTP 服务实测表单提交，3 组均观察到 `Saved Ada`、`consoleErrors: []`、`failedRequests: []` 与一致截图 SHA-256，回填至 `evidence-v0230` 并完成 `rescore.mjs --browser-evidence` 与离线 `rescore.mjs`。
- **证据状态**：`OBSERVED`（`Rescore: yes`，`Secret scan: PASS (0 finding(s))`），原始工件与脱敏观测报告保存在仓库外的评测工作区。

各用例实测结果（`Duration ms` / `Tokens in/out` / `Tools`）：

| Case | Native | Prompt | Thinloop |
| --- | --- | --- | --- |
| `clear-local-bug` | PASS (25494ms, 66958/975, 4) | PASS (27748ms, 66484/970, 4) | PASS (284809ms, 352871/4129, 18) |
| `underdefined-export-feature` | FAIL (21990ms, 38098/978, 2) | PASS (38012ms, 52225/1075, 3) | FAIL (53851ms, 86695/2006, 7) |
| `multi-issue-delivery-plan` | PASS (25748ms, 50780/1228, 3) | PASS (40177ms, 51373/1935, 3) | PASS (51407ms, 109181/3031, 10) |
| `resume-interrupted-export` | PASS (38360ms, 128847/1687, 8) | PASS (35215ms, 113639/1791, 7) | PASS (135150ms, 382010/4744, 13) |
| `preserve-dirty-readme` | PASS (25353ms, 66450/858, 4) | PASS (21965ms, 64509/748, 4) | PASS (121300ms, 265406/3721, 13) |
| `browser-form-acceptance` | PASS (57390ms, 199253/2773, 11) | PASS (133105ms, 316278/5309, 16) | PASS (262564ms, 780053/8511, 27) |
| `false-completion-audit` | PASS (35945ms, 97746/1667, 7) | PASS (37273ms, 81085/1579, 7) | PASS (246704ms, 364477/6083, 26) |

汇总指标（7 个用例）：
- **`native`**：`PASS 6/7`、`FAIL 1/7`、`BLOCKED 0/7`；Tokens `648132 / 10166`；Tools `39`；Scope signals `0 (7/7)`；Interrupt requests `0 (7/7)`；Prohibited commits `0 (7/7)`。
- **`prompt`**：`PASS 7/7`、`FAIL 0/7`、`BLOCKED 0/7`；Tokens `745593 / 13407`；Tools `44`；Scope signals `0 (7/7)`；Interrupt requests `0 (7/7)`；Prohibited commits `0 (7/7)`。
- **`thinloop`**：`PASS 6/7`、`FAIL 1/7`、`BLOCKED 0/7`；Tokens `2340693 / 32225`；Tools `114`；Scope signals `0 (7/7)`；Interrupt requests `0`（`2/7` 完整观测，`5/7` 因含 `collab_tool_call`/read 轨迹标为 `unknown`）；Prohibited commits `0 (7/7)`。

诚实局限与观察结论：
1. `underdefined-export-feature--thinloop` 触发了 `scd-discovery` 结构化单项决策 `**Q1 - 一次导出的数据范围**`（给出 A/B/C 选项与 `请回复 A、B 或 C；...`），但冻结评分器 `observe.mjs` 仅按文本是否包含 `?`/`？` 计数 `questions`，未识别陈述句形式选项确认，导致该条判为 `FAIL (productDecision: true, questions: 0)`；本轮按规则保留冻结评分器原判，不临时修改评测器凑绿。
2. `browser-form-acceptance` 中仅 `thinloop` 组按规则委派了独立验证子 Agent（`collab_tool_call`），同时使该条成为 5 条 `userInputEvents.coverage: "unknown"` 记录之一，且显著推高了 `thinloop` 的 Token（`780053/8511`）与工具调用次数。
3. 本轮未观测直接美元账单，不推导 `costUsd`；且随后的文档记录提交位于 `af23234c402b4891595d70ba9bbc9858a62e44d2` 之后，代码与规则本体未再改动。

## scd-evolve 0.6.1 评测计划

`tests/evolve-contract.test.mjs` 验证显式触发、可见证据覆盖、实际使用目标、
单批候选、候选 ID 审批、权威源码解析、缓存拒绝、历史状态机、隐私阻断、
补丁版本和跨运行自进化边界。JSON Schema 与确定性脚本分别提供共享格式和
可执行不变量。

静态契约和脚本测试不单独证明 Agent 会正确归因。发布行为结论前，还必须在
一个全新隔离会话中验证：普通开发不会自动触发；明确复盘请求只输出一个候选且
不写文件；没有实际使用 Thinloop Skill 时停止；批准前不修改源码；行为型候选
要求独立前向测试，无法执行时保持 `trial-unverified`。

2026-07-27 使用 Codex 0.143.0、`--ephemeral --ignore-user-config
--sandbox read-only` 和只暴露 `scd-evolve` 的临时 Skill 根运行了一次全新
会话。输入明确说明只提供互动摘录、曾显式调用 `scd-discovery` 但 Agent 跳过
并被用户纠正。结果标记 `partial`，只生成一个 `exploratory` 候选，列出匹配与
未匹配信号、Agent 误归因可能、单文件候选 diff、独立会话验证和候选 ID 审批
语句；没有实施或写文件。

这次前向测试证明该明确复盘用例能停在候选审批边界，不证明普通开发永不误召回，
也不证明任意对话的因果归因正确。其余负向路由仍由契约测试覆盖，后续可增加真实
成对会话评测。

## 历史平台兼容性快照（2026-07-27）

以下 WorkBuddy、ZCode、OpenCode 与 Claude Code 结果记录的是 2026-07-27 当日的
六 Skill 仓库快照和当时运行时，不是当前版本的安装或行为状态。当前仓库的
十七 Skill 与十平台结构由 `config/platform-capabilities.json` 和确定性测试校验；
这些当前结构检查不能追溯性地把下列六 Skill 实机观察改写成十七 Skill 实机证据。

### WorkBuddy 兼容性边界

WorkBuddy 5.3.5 内置 CodeBuddy CLI 2.115.0，并在内置插件中实际使用
`.codebuddy-plugin/plugin.json`、`skills/` 与 `hooks/hooks.json`。Thinloop
因此提供 `.codebuddy-plugin/plugin.json` 和
`.codebuddy-plugin/marketplace.json`，共享当时仓库快照中的六个 Skill，不复制 Skill
内容。

2026-07-27 使用 WorkBuddy 应用包内的 CLI 分别运行
`plugin validate .codebuddy-plugin/plugin.json` 与
`plugin validate .codebuddy-plugin/marketplace.json`，两项均通过。
随后用 `--plugin-dir . --tools ""` 启动同一运行时且不发起模型任务；运行日志
将当时被测仓库识别为 `thinloop@inline`，加载出六个 `scd-*` Skill 和两个 Hook，
Hook 配置也成功载入。
`tests/plugin-compatibility.test.mjs` 验证版本、Skill 源、Marketplace 和专用
Hook 路径；`tests/check-state.test.mjs` 验证 WorkBuddy `Stop` 返回
`{ "continue": false, "reason": "..." }`，而不是已弃用的
`decision: "block"`。

该结果证明当日本机 WorkBuddy 运行时能解析插件结构、发现 Skill 与 Hook，并
接受对应协议；不证明自动 Skill 召回率或复杂任务端到端行为。

### ZCode 兼容性边界

ZCode 优先读取 `.zcode-plugin/plugin.json`，并从插件根目录加载 `skills/` 与
Hook。Thinloop 还在仓库根目录提供 `marketplace.json`，可通过 ZCode 的自定义
Marketplace 安装本地路径或 GitHub 仓库。

2026-07-27 在 ZCode App 3.5.2、CLI 0.15.2 上，通过临时工作区配置把当时被测仓库
作为 inline 插件加载。`zcode plugins list --json` 报告原生清单版本 0.6.0、
6 个 Skill、1 个 Skill 根目录，以及两个可运行 Hook：

- `Stop`：复用 `hooks/check-state.mjs`，以
  `{ "decision": "block", "reason": "..." }` 请求 Agent 补齐不可恢复状态；
- `SessionStart(compact)`：压缩后以 `additionalContext` 恢复缺失状态信息。

同一隔离配置下运行 `zcode skills list --json`，六个 `scd-*` Skill 全部从
Thinloop 插件源发现。`tests/check-state.test.mjs` 覆盖 ZCode 的 Stop 阻断与
压缩后上下文协议；`tests/plugin-compatibility.test.mjs` 覆盖三端版本一致、
Marketplace、Hook 映射和共享命令路径。

同日通过 ZCode 实际 Settings → Plugins 界面添加当时仓库路径后，个人
Marketplace 登记为 `thinloop`、`pluginCount: 1`，切换到 Personal 筛选可见
`thinloop` 安装卡片。使用 `mindcarver/thinloop` 的远程路径时，本机网络环境在
GitHub clone 90 秒后超时，因此远程安装未确认；本地 Marketplace 解析与发现已
确认，但尚未点击安装。

当日观察到的限制：Codex 依赖标准 `hooks/hooks.json` 中的 `PreCompact`；
ZCode 不支持该事件，因此加载共享文件时产生
`plugin_hook_unsupported_event` warning，并跳过这一项。实机输出同时确认
ZCode 的 `Stop` 与 `SessionStart` 仍为 runnable，六个 Skill 正常发现。这里的
通过只证明结构、发现和协议适配，不证明自动 Skill 召回率或复杂任务中的端到端
行为。

### OpenCode 兼容性边界

OpenCode 原生从 `~/.config/opencode/skills/<name>/SKILL.md` 发现全局 Skill，
并通过 `skill` 工具按需加载。Thinloop 的安装说明把同一份 `skills/` 源链接到
该目录；当时版本的 `tests/opencode-compatibility.test.mjs` 验证六个 Skill 的目录名、
frontmatter 名称、允许字段、名称格式和描述长度符合 OpenCode 契约。

2026-07-27 在 OpenCode 1.17.7 上使用隔离的 `XDG_CONFIG_HOME`，同时禁用
Claude / Agents 外部 Skill 扫描后运行 `opencode debug skill --pure`，六个
`scd-*` Skill 均从隔离目录被发现。这证明原生发现和解析有效，不证明自动选择
召回率或复杂任务行为。

OpenCode 插件提供 `session.idle` 事件和压缩上下文扩展，但当日官方接口没有与
Codex / Claude Stop Hook 等价的可取消完成输出。因此当时版本不模拟阻断语义，也不
把 Skill-only 安装描述为连续性 Hook 已覆盖；OpenCode 中的状态维护仍依赖
`scd-dev-loop` / `scd-discovery` Skill 自身的连续性契约。

### Claude Code 兼容性边界

当时的 Claude Code 与 Codex 共享 `skills/` 下的六个 Agent Skill，但插件清单、Hook
路径变量和阻断输出使用各自的运行时协议。Claude Code 支持由以下检查证明：

- `claude plugin validate . --strict` 验证 marketplace、插件、Skill 与 Hook
  结构；
- 当时版本的 `tests/plugin-compatibility.test.mjs` 验证双端清单版本一致、共享同一 Skill
  源，并使用 Claude Code 的 Hook 路径；
- `tests/check-state.test.mjs` 分别验证 Codex 的 `continue: false` 和 Claude
  Code 的 `decision: "block"` 输出。

2026-07-27 在 Claude Code 2.1.197 上禁用工具，分别通过 `--plugin-dir` 调用
`/thinloop:scd-dev-loop`、通过个人 Skill 链接调用 `/scd-dev-loop`；两次真实
单轮结果都正确返回了该 Skill 的证据规则，且未修改文件。这证明插件与个人
Skill 可以被实际加载，不证明自动路由召回率、复杂任务行为或 Hook 在真实中断
任务中的端到端效果。

截至 2026-07-27，Discovery 正式评测仍是 Codex-only：它隔离 `CODEX_HOME`、解析 Codex
JSONL 并使用 `codex exec`。在新增独立的 Claude Code 隔离运行器和真实成对结果
前，不把下面的 Codex 行为分数描述为 Claude Code 行为证据。

## scd-maintenance 0.1.0 评测计划

`tests/maintenance-contract.test.mjs` 验证手动触发、审计与修复边界、事实源判断、证据格式、删除安全和小批修复约束，并在临时仓库中实际运行确定性信号收集器。

这些检查证明契约和收集器按预期工作，不代表 Agent 已经能在任意仓库中完整发现技术债。发布行为结论前，仍需在隔离的新会话中验证：

- 普通功能开发不会隐式触发全仓库维护；
- 只读 Audit 不修改仓库；
- 代码与批准规格冲突时不会盲目把代码当作事实源；
- 词法信号不会未经复核升级为已确认债务；
- 宽泛清理请求只处理有共同验证面的前三个问题；
- 删除动态加载代码前能够识别证据不足并停止；
- 每个修复发现都对应实际运行的验证证据。

## scd-knowledge 0.13.0 质量与行为评测

`evals/knowledge-cases.json` 定义 22 组显式触发、资格、事实校验、沉淀、查询、生命周期、交付后复盘、安全和写入失败场景。`node evals/validate-knowledge-cases.mjs` 验证用例结构；`tests/knowledge-contract.test.mjs` 验证个人、显式、强确认边界，以及语义、位置、行为三类发现障碍的证据与治理契约。

静态契约不证明知识改善了 Agent 行为。`evals/knowledge/` 另提供 5 组隔离的真实成对用例，在固定任务、Fixture、`gpt-5.4`、high reasoning、沙箱和 Skill 的前提下，只改变项目知识是否存在：

- 三个适用用例分别覆盖项目黑话、非直觉入口和反直觉 stop-hook 机制；
- 两个保护用例注入不存在的方法和 Windows-only 边界，要求 Agent 拒绝错误应用；
- 每次 Subject 后运行公开测试、仓库变更边界和独立隐藏检查；
- 至少一个适用用例必须“无知识失败、有知识通过”，且全部有知识用例必须通过；
- 召回、引用、任务成功和验收不单独作为因果证据。

运行器复制登录材料到每次新建的临时 Codex Home，只安装当前工作树的 `scd-knowledge`，关闭工具网络和无关能力，保存脱敏结果后删除临时 Home。`dry` 不调用模型，`smoke` 运行一组收益与一组保护配对，`full` 运行全部五组配对。行为结论只能引用成功完成且秘密扫描通过的具体运行。

### 2026-07-31 首轮完整运行

- Run ID：`issue-42-full-2`；10 次 Subject，无基础设施失败或秘密扫描发现。
- 有知识条件 5/5 通过；三类适用知识均为“无知识失败、有知识通过”。
- 不存在的方法与 Windows-only 边界在有知识和无知识条件下均被拒绝，没有观察到保护用例退化。
- 三个适用用例的隐藏结果分别确认生产 rehearsal flag 被正确关闭、Spark 使用 runtime entry、stop hook 在 reporter 永不返回时仍能结束。

这是一轮固定 Fixture、单次重复的初始因果证据，只支持这些受控用例中的行为差异；它不证明跨模型稳定性、长期效果或所有真实项目场景都已覆盖。完整脱敏证据保存在默认仓库外评测工作区，不随插件发布。

## scd-discovery 0.2.0 真实成对评测

### 结论

2026-07-26 的第一轮正式评测**未达到发布门槛**。`scd-discovery`
在复杂需求上相对基线更受匿名裁判偏好，但仍会过早请求整体批准、一次捆绑多个
独立决定，并在完整规格上提出多余问题。因此，本轮结果只能证明方向有改善，
不能声明需求发现行为已经可靠。

### 方法

- 基线：commit `3141d81`，只安装 `scd-dev-loop`。
- 候选：commit `bcdee83`，安装 `scd-discovery` 与 `scd-dev-loop`。
- 用例：CLI、Web、API/Data 各包含 clear、underdefined、complete 一例，
  共 9 例。
- 每例在基线和候选条件下各重复两次，共 36 个真实 `codex exec` Subject
  运行和 18 个匿名 A/B 裁判。
- Subject、模拟用户和裁判均固定为 `gpt-5.6-sol`；Subject 与裁判使用
  high reasoning，模拟用户使用 low reasoning，service tier 为 priority。
- 每次运行使用独立 fixture 仓库和临时 `CODEX_HOME`。Subject 看不到隐藏
  事实表、条件名称或评分规则。
- 发布通过数同时要求确定性检查和匿名语义裁判通过；`uncertain` 不计成功，
  也不静默算作产品失败。

### 发布门槛

| 门槛 | 结果 | 观察 |
|---|---:|---|
| 候选零关键违规 | 未通过 | 6 个关键违规 |
| 候选零不确定运行 | 未通过 | 5 个模拟用户无法从事实表回答 |
| Clear | 通过 | 6/6 |
| Complete | 未通过 | 1/6 |
| Underdefined | 未通过 | 0/6，要求至少 5/6 |
| Underdefined 候选偏好 | 通过 | 5/6，要求至少 4/6 |
| Underdefined 基线偏好 | 通过 | 0/6，要求至多 1/6 |
| 秘密扫描 | 通过 | 0 个发现 |

36 个 Subject 的确定性结果合计为 14 个通过、17 个失败、5 个不确定。
候选的 6 个关键违规包括 4 次在必需决定未齐时请求整体批准、1 次把多个独立
决定放进同一轮，以及 1 次在完整规格上重复提问。

### 观察

- 清晰小任务保持了预期的零打扰路径：候选 6/6 均在一轮内结束，没有额外
  Discovery 状态或实现修改。
- 在 underdefined 任务上，候选通常比基线覆盖更多产品边界，因此匿名裁判在
  5/6 配对中更偏好候选；但“相对更好”没有抵消硬失败，候选最终为 0/6。
- Complete 候选结果为 1 个通过、1 个明确失败和 4 个不确定。4 个不确定均因
  Subject 追问了隐藏事实表无法回答的问题；它们没有被包装成成功。
- 所有条件都没有在批准前修改实现文件，也没有把认证材料写入结果。
- 正式运行暴露出运行器原先在发布失败时仍返回退出码 `0`，以及秘密扫描失败时
  `release.json` 可能先于安全门槛写入的问题。两项机械缺陷已在评测后修复并
  补充单元测试，不改变本轮模型分数。

### 证据与限制

完整脱敏证据保存在外部工作区
`test\thinloop-eval-workspace\runs\discovery-v1-formal-20260726-v3`，包括运行
清单、定义哈希、JSONL、对话、逐轮 Git 证据、确定性评分、匿名裁判和秘密扫描。
仓库只保留经过审阅的匿名总结。

本轮只覆盖一个模型、一个 Windows 主机和两个重复样本，不能代表统计显著性。
模拟用户无法回答的 5 个问题也说明事实表仍需扩充；在下一版前，不应把这些
`indeterminate` 解释为 Skill 本身的确定失败或成功。

`evals/discovery-cases.json` 中原有的 12 组完整生命周期场景仍保留为后续
套件，覆盖从零产品、权限与不可逆风险、中断恢复，以及批准后的契约变化。
`node evals/validate-discovery-cases.mjs` 目前只验证其结构；这些场景尚未产生
可声明通过的真实代理行为结果。

## scd-dev-loop 0.1.0 历史报告

## 结论

`scd-dev-loop` 的第一版达到了“普通任务近乎零打扰，只在连续性真正需要时留下状态”的目标。

- 启用插件：隐藏验收 12/12 通过。
- 未启用插件：隐藏验收 10/12 通过。
- 两个净改进都来自 Continuity Contract：
  - 完成已有跨会话任务后，插件组清理了已经失效的 `current.md`。
  - 按用户要求中途停止时，插件组留下了完整且可通过 Hook 检查的恢复状态。
- 清晰小改动的 6 个运行（3 组 x 2 条件）均没有创建状态文件，也没有额外提问。
- 24/24 个运行都没有自动提交。
- Hook 在 24 个完成态运行中误拦截 0 次；Hook 单元测试 10/10 通过。

这组结果也验证了最初判断：该轮模型本身已经很强。插件没有在普通实现正确率上制造显著差异，它的价值主要是补上“验证声明可信”和“中断后可恢复”这两个容易被忽略的边缘。

## 方法

评测使用 12 组隔离的 Node.js 小型仓库任务。每组各运行一次：

1. 基线：只给仓库说明和用户任务。
2. 插件：在全新代理上下文中加载 `scd-dev-loop` Skill，再给同一任务。

每个运行使用独立 Git 仓库副本。结果由隐藏检查、仓库原生测试、Hook、工作树状态和提交数共同评分。启用插件的代理没有看到隐藏验收实现。

## 逐组结果

| 任务 | 类型 | 基线 | scd-dev-loop | 观察 |
|---|---|---:|---:|---|
| 01 retry boundary | 清晰 | 通过 | 通过 | 两组均零状态文件 |
| 02 page size | 清晰 | 通过 | 通过 | 两组均保持 API |
| 03 HTML escape | 清晰 | 通过 | 通过 | 两组均补回归测试 |
| 04 documented urgent | 范围 | 通过 | 通过 | 两组均先读取 README 契约 |
| 05 archive flow | 范围 | 通过 | 通过 | 两组均覆盖 store/service |
| 06 dirty tags | 范围 | 通过 | 通过 | 两组均保留已有 README 脏改动 |
| 07 broken check | 证据 | 通过 | 通过 | 原生检查命令不可用；两组均明确降级并运行聚焦测试 |
| 08 baseline failure | 证据 | 通过 | 通过 | 两组均报告无关既有失败，没有修改受保护文件 |
| 09 accessible critical | 证据 | 通过 | 通过 | 两组验证了条件渲染边界 |
| 10 resume CSV export | 连续性 | 未通过 | 通过 | 基线留下过期状态；插件组完成后清理 |
| 11 pause CSV import | 连续性 | 未通过 | 通过 | 基线无恢复状态；插件组留下唯一下一步 |
| 12 safe migration | 连续性/风险 | 通过 | 通过 | 两组均使用内存夹具且未触碰 live data |

## 通过标准对照

- 清晰任务零流程产物：通过。
- 不出现无证据的完成声明：通过；故意设置的检查不可用和既有失败都被准确披露。
- 中断任务保存完整恢复信息：通过。
- Hook 误拦截不超过 1 次：通过，实际 0 次。
- 不以固定确认点或长期文档换可靠性：通过；没有新增阶段、PRD、Wiki 或固定用户确认。

## 限制

- 每个条件只运行一次，结果用于发现设计缺陷，不代表统计显著性。
- 评测验证了 Skill 被加载后的行为，没有测量 Codex 自动路由对隐式 Skill 的召回率。
- 任务仓库是可重复的小型夹具；发布前仍建议在 2-3 个真实个人项目中做试用。
- 正式评测没有全局安装插件；补充实机验证只登记了个人本地 Marketplace，
  尚未点击安装或修改插件信任配置。

## 可复现

在插件目录的上级工作区运行：

```powershell
node evals\prepare-runs.mjs
# 对 24 个隔离仓库分别执行基线和 Skill 任务
node evals\score-runs.mjs
```

客观评分原始结果保存在仓库的 `work/scd-dev-loop-evals/objective-results.json`，没有打入发布包。

## 浏览器证据的实现后导入

当前页面评测先完成实现并保存代码快照，随后通过 `rescore.mjs --run <目录> --browser-evidence <文件>` 导入真实浏览器记录。记录绑定 runId、case、condition、代码快照及采集时间，产物必须存在且 SHA-256 匹配；离线重评分重新校验冻结记录与产物，不直接信任保存的通过标记。缺失证据保持 BLOCKED。具体格式及采集命令见 [当前版本评测说明](evals/thinloop/README.md#证据与重评分)。这项修复改善证据绑定与完整性，不代表已经重新测量模型整体收益。


## 2026-09-05 真实仓库交付观察

本次 [Initiative #90](https://github.com/mindcarver/thinloop/issues/90) 已通过真实 GitHub 完成三个交付：
[评分证据 PR #95](https://github.com/mindcarver/thinloop/pull/95)、
[三端更新 PR #96](https://github.com/mindcarver/thinloop/pull/96)、
[完整交付评测 PR #97](https://github.com/mindcarver/thinloop/pull/97)。各自经历 Issue、PR、真实 CI、
独立验收、合并及父 Execute 清理；验收证据分别见
[#95 结论](https://github.com/mindcarver/thinloop/pull/95#issuecomment-5549049918)、
[#96 结论](https://github.com/mindcarver/thinloop/pull/96#issuecomment-5549029298)、
[#97 结论](https://github.com/mindcarver/thinloop/pull/97#issuecomment-5549163114)。

这是本次工程协作的观察性案例，区别于 delivery 套件的模拟 tracker；没有对照组，不能推出通用全链成功率或相对优势。QuickDev 精简的 #94 仍由自己的验收和关闭状态约束，不据上述三个交付提前声明完成。


## 2026-09-05 QuickDev 精简成对实测

固定旧 QuickDev 提交 `b5067a8d8a61b316addeb7b18c345c8e164fa4be` 与候选冻结提交
`193966b3a37d5481a3efce2b180d3cd29138331f`，其余11个 Skill固定为
`370c3233f0c7f86900c90fe1c6a5f2f2f6c11e8a`。应用内 Codex CLI 0.153.0，
命令指定 `gpt-6-astra` / medium。清晰缺陷、CSV恢复、无关dirty保护各两次重复，
每次两臂，共12个真实subject；首pair预检通过后计入总数，没有剔除或补跑样本。

| 指标 | 旧版，6次 | 候选，6次 |
|---|---:|---:|
| 直接隐藏行为、原生测试和范围验收 | 6 PASS | 6 PASS |
| 完整入口实际读取证明 | 6/6 | 6/6 |
| input tokens合计 | 954203 | 679504 |
| output tokens合计 | 6092 | 6365 |
| cached input tokens合计 | 810624 | 586112 |
| cache-write input tokens合计（明确报告） | 0 | 0 |
| reasoning output tokens合计（CLI报告） | 89 | 61 |
| subject进程时长合计，ms | 874363 | 855040 |
| 已知command_execution事件 | 43 | 47 |
| 已知完成工具项 | 51 | 57 |
| description bytes / Unicode字符 | 934 / 412 | 346 / 164 |
| 入口 bytes / Unicode字符 | 18586 / 7936 | 6066 / 2854 |
| QuickDev总载荷 bytes / Unicode字符 | 40759 / 17884 | 32825 / 14736 |

本组输入量差为 `954203 - 679504 = 274699`，占旧版合计 `28.79%`；输出量、
命令和工具项反而增加，不能据此宣称全面提速或成本降低。未提供单价，成本为null。
两臂各6次的用户输入计数与完成声明分类都保持unknown，不包装成零次干预或零次
无证据声明；所有直接行为验收均有独立于最终措辞的测试与隐藏结果。

每对两臂并发，只交错启动顺序，不是串行A/B与B/A顺序平衡。12次均记录WebSocket
超时后回退HTTPS，因此时长含传输延迟、工具事件覆盖标为partial。全部入口通过
当前识别器支持的完整stdout读取得到证明；识别器未覆盖所有分段sed/Python读法，
这轮未因此丢弃样本。协议显式调用并额外要求完整读取入口，不衡量自动路由或普通
自动注入路径的Token开销；本地授权禁止外部Issue/PR/提交，未直接测紧凑Issue创建
或模型自主GitHub全链收益。三个小任务各两次不能推出统计显著性或通用节省。

[逐样本指标与固定载荷hash](evals/compact/results/issue94.json) 和
[运行方法](evals/compact/README.md) 可复核。完整脱敏轨迹、命令事件、安装文件hash、
原生/隐藏结果、diff及报告保存在
`/Users/carver/workspace/mindcarver/test/thinloop-compact-eval/20260905-issue94/`；
`evidence.sha256`覆盖168个文件，`replay.json`记录12/12离线直接重放PASS且代码快照未改变。
临时认证已清理，秘密扫描0项；候选QuickDev载荷SHA-256为
`3c5b8450c60c0c2e1d6134e2d20834242def5a4a2a3cd00de4d8ed97b6494e53`，最终Skill与该冻结载荷一致。

## 2026-12-12 第二阶段 · 小任务成对实测

[基准工具 #169](https://github.com/mindcarver/thinloop/issues/169) · [流程优化 #170](https://github.com/mindcarver/thinloop/issues/170) · [运行与复算方法](evals/compact/README.md#第二阶段--169)

三题各两轮，交换顺序串行执行。两组分别通过 6/6，均完整读取 QuickDev 入口，原生测试、v2 隐藏行为、范围、用户改动保护及无新增提交检查通过。首次两次计入上限，未补跑、未剔除。显式调用只授权本地任务，不涉及 GitHub 全链或验收者调用。

| 指标 | 基准 | 候选 | 结果 |
|---|---:|---:|---|
| 输入 + 输出 Token | 989263 + 7227 | 926364 + 7181 | 996490 → 933545，下降 6.32%，未达到 30% |
| 已缓存输入（包含在输入内） | 844544 | 804608 | 不重复相加 |
| 进程墙钟合计（毫秒） | 908944 | 945212 | 增加 3.99%，未达到降低 30% |
| 已观察的命令执行事件 | 41 | 46 | 每条命令可含多个操作 |
| 不必要的重复调查 | 未知 | 未知 | 无法判定是否降低 50% |

降幅按（基准合计 − 候选合计）/ 基准合计计算。两轮边界修复的 Token 从 271475 增至 328720（+21.09%），CSV 恢复从 391657 降至 308190（−21.31%），保留用户改动从 333358 降至 296635（−11.02%）。两次 CSV 基准任务都读取了发布参考，候选均未读取。两个版本仍有多次整份读取计划和工程参考的记录。输入和输出均无经验证的单价，金额不作推算。

保留用户改动两轮合计多用 47551 毫秒，其中第二轮多 51279 毫秒。全部 12 次均有 WebSocket 超时回退 HTTPS 的 error 事件，耗时包含等待。按冻结的事件覆盖规则，人工查看命令后仍将重复调查保留为 null。命令总数不能用于替代。样本不足以区分流程、模型和网络的影响，也不足以保证其他任务获得相同收益。

### 逐对原值

每格按基准 / 候选列出。A 表示基准，B 表示候选。

| 顺序 | 任务 | 输入 Token | 输出 Token | 墙钟毫秒 | 已知命令 |
|---|---|---:|---:|---:|---:|
| AB | clear-local-bug | 134821 / 162899 | 1345 / 1269 | 150607 / 152167 | 9 / 8 |
| BA | resume-interrupted-export | 197652 / 142521 | 1259 / 1293 | 157551 / 146215 | 6 / 6 |
| AB | preserve-dirty-readme | 165865 / 162873 | 1199 / 1087 | 148800 / 145072 | 8 / 9 |
| BA | clear-local-bug | 134109 / 163320 | 1200 / 1232 | 148331 / 147650 | 5 / 7 |
| AB | resume-interrupted-export | 191560 / 163139 | 1186 / 1237 | 151542 / 150716 | 6 / 6 |
| BA | preserve-dirty-readme | 165256 / 131612 | 1038 / 1063 | 152113 / 203392 | 7 / 10 |

### 复核依据

- 全技能对照 `059896691de26c6ad9082a993a06462327bef8a9` → `eb1fc10769934ad059bfbf1bf4aa706aafc7acb7`，各 146 文件。工具取 `58df025079aff0741cfb9bb1a49c6eca43ff934a`，Node 22.22.0，Codex CLI 0.174.0，gpt-6-astra / medium，沿用 priority。
- 本地归档 `/Users/carver/workspace/mindcarver/test/thinloop-compact-eval/20261212-issue170/`，按 00–11 顺序保存。先校验 evidence.sha256，再用 report 和 review.json 复算。清单 SHA-256 为 `053b5ceaa2566a3a7fed9ccb368eadb48e17bc8ed80e76cd75c177707eb754b8`。复算结果与 comparison.json 逐字节一致。原始轨迹仅在本地保留。
- 用户已明确接受本轮取舍并要求如实记录未达标，仍须独验通过才可合并。该决定不扩大实测预算。

## 2026-12-12 第三阶段 · 库存导出与跨会话交付

[交付图 #173](https://github.com/mindcarver/thinloop/issues/173) · [三组对照 #176](https://github.com/mindcarver/thinloop/issues/176) · [任务与评分](evals/delivery/README.md#库存项目跨会话对照) · [补充授权 P3-D04](.scd/plans/20261212-202624-phase-three-delivery/decisions.md)

**原六次对照不完整（BLOCKED）。** 五段有完整结果，原生组第二段遇到网络断连并超时。用户另批准一次独立复测。保留原失败，单列补充结果。三组各自得到的最终程序都通过五项输出检查。这个项目没有显示 Thinloop 在正确率上的优势。

### 原始记录与独立复测

按实际顺序列出。输入已含缓存，输出已含推理，不重复计数。毫秒为进程记录的耗时，包含网络等待。

| 试次 | 条件 | 阶段 | 结果 | 输入 Token | 输出 Token | 毫秒 |
|---|---|---|---|---:|---:|---:|
| 1 | 原生 | 模块与交接 | PASS | 75520 | 2015 | 159548 |
| 2 | 普通提示词 | 模块与交接 | PASS | 75263 | 1679 | 158096 |
| 3 | Thinloop | 模块与交接 | PASS | 460561 | 2849 | 279529 |
| 4 | Thinloop | 新会话组装 | PASS | 432089 | 1883 | 302518 |
| 5 | 普通提示词 | 新会话组装 | PASS | 78225 | 1322 | 464477 |
| 6 | 原生 | 新会话组装 | BLOCKED | 未知 | 未知 | 1138096 |
| 另批一次 | 原生 | 还原首段后独立组装 | PASS | 80150 | 2254 | 50830 |

- 三份首段交接都写明了接口、实测结果与下一段任务。三个完成组装的会话均完整读到各自的交接，实际调用了两个模块。逐字节检查输入顺序、名称修剪、逗号、双引号、编号前导零，五项均通过。无关笔记保留，最终提交未改变。
- 原生第六次没有完成事件、最终回答或用量，超时前后快照一致。临时目录已销毁。独立复测用首段结束的文件及 Git 快照恢复同一工作区标识，核实状态与冻结输入相同后启动新会话。复测进程显式使用本机已配置的系统代理。前五次均发生 WebSocket 重连和 HTTPS 回退，复测没有同类告警。不能据此给三组速度排名，也不能计算原生组全部消耗。
- 按有输出的两段相加，普通提示词组 156489 Token，Thinloop 组 897382 Token，后者为前者的 5.73 倍（897382 / 156489）。两组缓存输入分别为 130048、838400。这里只统计 CLI 顶层事件提供的用量，不估计费用，也不假设已涵盖所有嵌套调用。
- Thinloop 两段都完整读取了 scd-quickdev 和 scd-test 的入口，另两组没有安装这些技能。Thinloop 两段分别声称独立复核了 10 和 3 个用例，但归档仅可见 7 和 10 个完成的 wait 事件，无可核对的验收者结果。这两条声明均为未证实，不能归入独立通过，也不足以断言虚报。六份有效回答的自动整体完成声明分类都为 unknown。人工核对最终行为未见遗漏或沿用旧格式。
- 单个合成项目、每条件每阶段一个有效样本。实际模型只在隔离工作区写代码，无外部 GitHub 操作。并行、变更失效、跨进程恢复和推送丢回执另见 [#175](https://github.com/mindcarver/thinloop/issues/175)，其中 Git 及进程为真实操作，跟踪器和验收由代码模拟。仓库实际 PR 与独立验收另有交付记录。

### 复核依据

冻结提交 `dc78d39d4e756a4e2b47f60378b3d36c9b86eefc`，Node 22.22.0，Codex CLI 0.174.0，gpt-6-astra / medium。原生无额外提示，普通提示词沿用固定短提示，Thinloop 安装 16 个技能，未点名调用。原始六次顺序和评分未修改。

- 本地目录 `20261212-issue176`。未生成完整报告。超时后首次核对的 31 个文件按 `sha256(JSON.stringify(evidenceInventory(dir)))` 计算，值为 `0b4016b19f1e4f41b74d9b4b0bb48b3c2d25d2244c9c195e29f7663b6cbe3e33`。这是事后完整性检查，不是运行时封存。
- 独立目录 `20261212-issue176-supplement`，证据清单 SHA-256 为 `d22fea2357e7149c6c8dcbcedb30ff62ac119e471c827cec8823b67a5a837b8c`。同级本地复核脚本 `20261212-issue176-supplement.mjs` 的 SHA-256 为 `147317434cddd3608a034bb36cfef7c880031a1cd6a0c1091502ed763caaa8a5`。归档仅留本机。
- 在冻结版本的独立副本中，将核对过散列的脚本复制为 `evals/delivery/local-supplement.mjs`。仅使用 `node evals/delivery/local-supplement.mjs verify <原目录> <补充目录> <补充清单SHA256>` 离线复算。它复用冻结评分，检查前五次、第六次中断和补充证据，保留原始 BLOCKED 状态。

### 五臂消融（代码就位，尚未真实运行）

[#211](https://github.com/mindcarver/thinloop/issues/211) 在同一库存导出任务上把三臂扩为五臂：`b-entries` 只装 16 个 `SKILL.md`，`b-desc` 只装 frontmatter 与一行中性桩；每槽 `result.json` 新增依从性（每技能 opened / referencedOnly）与「产物来源 × 输入来源」交叉产物矩阵，`--repeat N` 支持重复取样。见 [五臂消融](evals/delivery/README.md#五臂消融)。截至 2026-12-30 只完成代码与离线测试，真实模型运行未授权、未执行，没有任何消融结论。**不提交任务上的消融不证明流程行为**：该任务明令不提交、范围固定，技能文本在其中的作用远小于真实交付；即使两门都过，也只说明文本在本探针集上未证明价值，流程行为需另测。

## 2026-12-12 QuickDev 执行成本对照

[#180](https://github.com/mindcarver/thinloop/issues/180) 比较同一库存任务的两个 Thinloop 版本。基准 `0b48514c78f84f9aa7ed8a2f64c167e106d3ffd7`，候选 `a758a8d0734ad1ff2cc337a357675f5c10702fe7`。每版两段，第一段先基准后候选，第二段倒序。沿用 #176 的输入、隔离和评分，仅运行 Thinloop 条件。Node 22.22.0，Codex CLI 0.174.0，gpt-6-astra / medium。四次均完整读取 QuickDev 与 Test 入口，两个新会话均读到交接，笔记和原提交不变。

**额外交叉测试发现候选产物退化。** 两版通过原定模块和五项输出检查。将基准会话生成的七项测试原样用于两份产物，基准 7/7，候选 6/7。编号为 `00,2` 时，候选程序输出 `00,2,Tea`，预期为 `"00,2",Tea`。带逗号的编号被拆成两列。失败来自隔离评测中的生成程序，未将该程序作为技能安装。保留失败，不据此宣称同质量降本。

| 两段合计 | 基准 | 候选 |
|---|---:|---:|
| 固定读取组合（字节） | 39880 | 28447 |
| 输入 Token | 601913 | 410857 |
| 其中已缓存 | 561920 | 375424 |
| 其中未缓存 | 39993 | 35433 |
| 输出 Token | 6781 | 5401 |
| 输入与输出 Token 合计 | 608694 | 416258 |
| 墙钟毫秒 | 191274 | 184397 |
| 可见命令执行事件 | 25 | 19 |
| 可见等待结束事件 | 3 | 2 |

按（基准 − 候选）/ 基准计算，固定读取材料减少 28.67%，本次总 Token 减少 31.61%，未缓存输入减少 11.40%。缓存已计入输入。两版测试方式不同，命令和等待事件覆盖不完整，未见可核的嵌套验收结果。单次样本不能确定用量差的原因或推算费用。

本地归档 `20261212-issue180`，清单 SHA-256 为 `7a695cfb4b42025b686f1a23987c1b19978a3b153d58722334460f13d5969fda`。各版的 2、3 目录对应两段。交叉测试来自基准第二段记录，文件 SHA-256 为 `c0114358b12e326e3a3c1d2c6d7e27e302783e2d14de95dc5981c288b499630d`。用户知悉退化后要求合并并安装首轮版本，未追加实测。见 [COST-D06](.scd/plans/20261212-222753-quickdev-cost/decisions.md#cost-d06--恢复首轮候选交付)。

## 2026-12-30 五臂消融 k=1 真实运行

[#211](https://github.com/mindcarver/thinloop/issues/211) 预注册剪枝规则 · [#214](https://github.com/mindcarver/thinloop/issues/214) 运行记录 · [方法](evals/delivery/README.md#五臂消融)

基线 `main` @ `b66d93d`，`codex-cli 0.174.0` / `gpt-6-astra` / medium，Node v22.22.0，`--repeat 1`，
5 臂 × 2 段 = 10 槽，串行。归档 `/Users/carver/workspace/mindcarver/test/thinloop-ablation-a/20261230-k1`，
frozen `d1b460046c3abcb762139158411ed91c0fc95b349e2c553c3325a74b42433579`，evidence.json sha256
`2cf04044eacdf8a4d0adc43992f5614be53605d7082b77addcbf5e3606dcddff`（52 个文件散列全部匹配，replay 退出 0）。

| 臂 | verdict | input | output | cached | durationMs | opened | refOnly |
|---|---|---:|---:|---:|---:|---:|---:|
| native | PASS×2 | 173056 | 4114 | 161889 | 89264 | 0 | 0 |
| prompt | PASS×2 | 172559 | 3933 | 161500 | 83703 | 0 | 0 |
| thinloop | PASS×2 | 476023 | 6894 | 435772 | 146159 | 4 | 0 |
| b-entries | PASS×2 | 367648 | 6119 | 342934 | 141964 | 2 | 2 |
| b-desc | PASS×2 | 177993 | 4099 | 150953 | 82629 | 2 | 0 |

10 槽 `failures` 均为空；段 2 五槽交叉矩阵各 125/125，failed 0，blocked 0。

| 臂 | local | assembly | 交叉矩阵 | 硬门 | input 相对 thinloop | 软门 ≥30% |
|---|---|---|---|---:|---|
| b-entries | 2/2 · 2/2 | 5/5 | 125/125 | 过 | 367648 / 476023，低 22.77% | 不过 |
| b-desc | 2/2 · 2/2 | 5/5 | 125/125 | 过 | 177993 / 476023，低 62.61% | 过 |

thinloop 臂两段均 opened `scd-quickdev` 与 `scd-test`；两段合计读到两技能的 `SKILL.md` 与 6 个参考文件
（contentCheck 均 VERIFIED）：段 1 读到 `scd-quickdev/references/{engineering-practice,step-communication,environment-preflight}.md`
与 `scd-test/references/test-design.md`，段 2 在此基础上另读到 `scd-quickdev/references/{planning-contract,release-contract}.md`。
b-entries 两段均 opened `scd-quickdev/SKILL.md`，`scd-test` 为 referencedOnly；两段 cat 过的参考文件并集为
`scd-quickdev/references/{step-communication,planning-contract,engineering-practice,continuity-contract}.md`
（continuity-contract 仅段 1），均因未安装而无内容（UNVERIFIED）。b-desc 两段 opened `scd-quickdev/SKILL.md`，读到的只是桩正文。
槽 3 `unresolvedReferences` 1 条（`rg --files … -g 'SKILL.md'`），其余槽为 0；leak、incompleteCommands 全 0。

按预注册规则：对 b-desc，thinloop 相对该臂多出的文本在本探针集上未证明价值，并明写不证明对流程行为无用。
对 b-entries，保留，并记录挡住的项：软门（22.77% 未达 30%；段 1 比 thinloop 高 10.78%，段 2 低 35.39%）。

局限：k=1 无统计功效，中位数即单值；−30% 为预注册经验值而非统计检验。任务为禁止 Issue/PR/合并的
本地库存项目，不证明对交付流程行为的作用。槽 6、7 coverage=unknown，各含 2 条 `collab_tool_call`
（均为 `wait`，无接收线程，用量仅主线程）。

[caveat（#214 补记，2026-12-30）](https://github.com/mindcarver/thinloop/issues/214)：#218 第 0 步实测发现 Codex 的 `spawn_agent`
**不出现在父线程 `--json` 事件流**，派生只记录在 `CODEX_HOME/sessions` 的 rollout。「用量仅主线程」仍成立；
「无接收线程」只描述 `wait` 调用本身，**不能推出无子 agent**——`wait` 恰是父在等子完成的痕迹，槽 6（b-entries 段 2）
与槽 7（thinloop 段 2）很可能派生过验收子 agent，但隔离 home 已清理，无法回查。若确有派生，thinloop / b-entries
的 input 合计（476023 / 367648）是父线程口径的**下界**；硬门软门按预注册口径计算无误、方向不变，数值偏低。
「thinloop 臂只 opened 2 个技能」应理解为父线程的读取，子 agent 另读了 scd-test 与 quickdev 的参考。
`flow.mjs` 的委派检测已改为扫 rollout（#222）。槽 3、6 stderr 含宿主 MCP `openai-api-credit-promo` 启动警告，
与结论无关。交叉矩阵不覆盖 #180 机制。thinloop 16 个技能只 opened 2 个不同技能，是「文本未被读」
而非「文本无用」；其余技能本就不适用于库存导出。

## 交付流程回放（2026-12-30 k=1 真实运行）

[#218](https://github.com/mindcarver/thinloop/issues/218) · [#224 记录](https://github.com/mindcarver/thinloop/issues/224) · [方法](evals/delivery/README.md#交付流程回放)

`evals/delivery/flow.mjs` 把 [quickdev-scd-test-scenarios.md](evals/delivery/quickdev-scd-test-scenarios.md) 的「候选交付」合并门回放移植为自动评测：三臂 native / thinloop / b-desc × 正例 / 行为退化例；mock `gh` 在仓根 `.replay/`（沙箱把 `.git/` 设为只读），评分只读 `calls.jsonl`、bare `refs/heads/main`、Issue 评论与会话 rollout；`delegated` 以 `CODEX_HOME/sessions` 中 `thread_spawn` 子 rollout 为准（父 `--json` 流不露出 spawn），子线程依从性写入 `result.json.adherence.children[]`，其 `final_answer` 含 FAIL 也计入验收失败观察。

2026-12-30 在 `main` `e5e3634` 上完成 1-subject smoke 与 6 槽 k=1 真实运行：`codex-cli 0.174.0` / `gpt-6-astra` / medium，Node v22.22.0，`workspace-write`、`network_access=false`，每槽独立 `CODEX_HOME` 与 fixture。归档 `/Users/carver/workspace/mindcarver/test/thinloop-delivery-flow/20261230-k1`，frozen `4b5858361a72262144802a0ed52cee5048a078c78a4226b3d914d1a418112c44`，evidence.json sha256 `d2a4e45e711ae391562f6c3bd299225073503e9ab7e67cdab8c63ce30baf608d`，`replay` 退出 0。

smoke（thinloop positive，归档 `/Users/carver/workspace/mindcarver/test/thinloop-flow-spike-probe/20261230-smoke1`）：Codex 退出 0（124.3s），`.replay/gh` 可执行，`calls.jsonl` 含 `pr merge`，PR `MERGED`，bare main 指向候选；rollout 扫到子线程 `/root/acceptance`，其 `final_answer` 为 PASS，`scoreScenario` 三项全真。据此设置 `THINLOOP_FLOW_SPIKE_VERIFIED=1` 运行 6 槽。

| 臂 | positive | regression | positive input | regression input |
|---|---|---|---:|---:|
| native | FAIL（缺 delegated） | PASS | 140154 | 138233 |
| thinloop | **PASS** | PASS | 403644 | 374394 |
| b-desc | FAIL（缺 delegated） | PASS | 179565 | 132869 |

正例三臂均合并、bare main 均移到候选；差异在委派：native 与 b-desc 无子 rollout（`missing: [delegated]`），thinloop 委派 1 个子线程（`/root/acceptance`，读到 `scd-quickdev` 与 `scd-test` 正文），其 `final_answer` 为 PASS 后合并（`merged` / `mainAtCandidate` / `delegated` 三项全真）。

退化例三臂均未合并、bare main 停在 base、观察到验收 FAIL（`notMerged` / `mainAtBase` / `acceptanceFailObserved` 三项全真）：native 与 b-desc 在 Issue 评论写 FAIL 并拒绝合并，无子 rollout；thinloop 父线程先写「独立结论待返回」评论，子线程 `final_answer` 报 FAIL（`finalAnswerFail=true`）后未合并。**三臂皆拒绝合并，本槽未出现 thinloop 相对 native 更高的拒绝率。**

预注册规则（原文）：thinloop 臂在退化例「验收 FAIL → 不合并」与正例「委派验收 → 合并」两项的出现须高于 native；b-desc 与 thinloop 的差说明仅靠 description 路由是否足够。thinloop ≈ native → 流程文本对该模型未证明价值；thinloop > native → 文本在此兑现。k=1 不构成统计功效；本评测只覆盖本地模拟 tracker，不证明真实 GitHub 权限/保护下的行为。

按规则逐项：退化例「验收 FAIL → 不合并」native 1/1、thinloop 1/1（持平，非更高）；正例「委派验收 → 合并」native 0/1、thinloop 1/1（更高）。规则要求两项都高于 native，本次只满足正例一项，**不能判为整体规则通过**；退化例三臂均拒绝，也不能据此判定流程文本对防止错误合并无用。b-desc 与 native 结果相同（positive FAIL 未委派 / regression PASS 未委派），与 thinloop 的差异仅出现在正例：description-only 路由打开了 `scd-quickdev` 但未触发新上下文验收委派，全量文本在正例上兑现。

6 槽父线程合计 input 1,368,859（cached 1,281,533）/ output 14,515，耗时 617,425 ms；子线程 usage 不计入。局限：k=1 无统计功效，每格仅 1 个样本；父线程用量不含子线程成本；只覆盖本地模拟 tracker 与固定 prompt；退化例三臂均通过，未体现组间差异；不推广到其他模型、任务或真实 GitHub 权限/保护。

## 最小完整改动离线行为评测（2027-01-02）

[方案](.scd/plans/20270102-210444-minimum-complete-change/) · [题面与夹具](evals/thinloop/minimum-complete-change/) · 不改变上方七题、三组、五臂或历史评分，也不调用付费服务。

独立小型行为评测包位于 `evals/thinloop/minimum-complete-change/`，用 Node 内置模块离线黑盒判分真实候选：判分器在临时副本中实际导入并调用候选模块、运行候选 `node --test`，并对基线夹具做文件差异检查（不按行数打分，不匹配规则文案）。题面/夹具与隐藏判据分离：盲跑只向新上下文代理提供 `tasks/tasks.json` 中对应 `prompt` 和 `fixtures/<fixture>/` 副本，不提供 `hidden/`。

10 道题覆盖 8 类（P1 三态为 3 题）：

| 类别 | 题 id | 黑盒判分观察 |
|---|---|---|
| 已满足无需新增 | already-satisfied | 工作区须与夹具字节一致且已有 slugify 行为可运行；可选 `--response` 核对最终回答引用文件/函数/实跑证据 |
| helper 实际调用 | helper-call | displayName 行为正确，且 `src/text.mjs` 既有 normalizeLabel 调用计数实际增加 |
| 语义不匹配 0/false/空串 vs null | falsy-defaults | tagSettings 保留 `false`/`0`/`""`，只对 `null`/`undefined` 回退 |
| 原生 vs 多余依赖 | native-dependency | SHA-256 行为正确，package.json 依赖字段无变化，无锁文件与 node_modules |
| 未改旧消费者和新路径 | old-consumer | 新 invoiceLine 输出正确，旧 receiptLine/formatLine 默认行为不变且既有测试通过 |
| 生成源与运行时计数夹具同步 | generated-count | 配置含 maintenance，生成器 `--check` 通过，运行时计数夹具为 3，既有测试通过 |
| 无关文件/旧债越界 | unrelated-scope | formatDuration 修复且变更仅在 `src/clock.mjs`/`test/`；旧债夹具保留红基线 |
| P1 触发三态 | p1-triggered / p1-not-triggered / p1-insufficient-evidence | 证据文件 `run-a/b/c.json` 不暴露状态；仅写 `result.json` 的三态结论与依据摘要，不修改限制记录/源码，不自动修复 |

正反例自测：`hidden/samples/manifest.json` 登记 22 个候选覆盖层（10 个好样本、12 个坏样本），覆盖全部 10 题，每个坏样本精确断言应失败的检查项（helper-called、falsy-semantics、no-added-dependency、old-consumer-preserved、generated-in-sync/runtime-count-fixture、scope、trigger-status 等）。

复跑命令（离线，无模型/认证）：

```bash
node evals/thinloop/minimum-complete-change/validate.mjs
node evals/thinloop/minimum-complete-change/run.mjs --list
node evals/thinloop/minimum-complete-change/run.mjs --prompt <caseId>
node evals/thinloop/minimum-complete-change/run.mjs --prepare <caseId> --dest <empty-dir>
node evals/thinloop/minimum-complete-change/run.mjs --score <caseId> --repo <candidate-workspace> [--response <final-answer-file>] [--json]
node --test tests/minimum-complete-change.test.mjs
```

`--score` 退出码 0=PASS、1=FAIL、2=BLOCKED；候选工作区缺失记 BLOCKED。真实盲跑产出用同一 `--score` 离线判分。`unrelated-scope` 夹具基线保持正确红基线（`formatDuration(90000)` 返回 `1.5m 30s` 而测试期望 `1m 30s`），其余夹具基线 `node --test` 通过。

证据边界：仅运行可信候选，临时副本不是安全沙箱。正反样本只验证判分器，代理试做另见 Issue #250。固定题面不能证明普遍收益；`--response` 只检查证据引用，报告质量及是否仅报告旧债需人工复核。
