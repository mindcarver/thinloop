# 完整交付协议与真实 Agent 最小评测

该套件分开回答两个问题，不把两种证据合并成产品有效性结论：

- `protocol`：真实 Git 仓库、bare remote、分支、worktree、提交与推送，配合**模拟文件 Issue/PR tracker**，能否执行交付门和故障恢复？这是确定性协议回归；其中验收者是代码检查函数，**不是模型或独立 Agent**。
- `model`：真实编码 Agent 能否实现一个有失败测试的任务，新上下文验收 Agent 能否亲自运行检查、拒绝错误完成声明并接受正确实现？通过后，确定性适配器完成提交、模拟 PR、合并、同步、清理和模拟 Issue 关闭。**后半段不是 Agent 自主操作真实 GitHub。**

它不替代 Thinloop 技能自然触发率、实际 GitHub 权限/保护规则、多平台表现或整体成功率的评测，也没有测量完整模型驱动的交付生命周期。

## 运行

仅需要 Node.js 22 与 Git 的协议回归（CI 运行此模式，无凭据、无模型请求）：

```sh
node evals/delivery/run.mjs --mode protocol
node --test tests/delivery-eval.test.mjs
```

显式启用真实模型 smoke（会使用现有 Codex 登录并产生模型用量；必须指定当前账号可用的 `--model`，没有隐式模型默认值）：

```sh
node evals/delivery/run.mjs --mode model --model gpt-6-astra --output work/evals/delivery-model
```

模型模式复用现有隔离 runner：独立临时 `CODEX_HOME`，仅复制现有认证，忽略用户配置与规则，编码 Agent 使用 `workspace-write`，验收 Agent 使用 `read-only` 和 `--ephemeral`；工具网络与应用、浏览器、多 Agent 功能关闭。没有外部 GitHub 写入。fixture、临时认证和工作树在结束后销毁；输出只保留脱敏轨迹、代码、diff、tracker 和结果。模型/CLI/认证缺失或不能执行时输出 `BLOCKED`、退出码 2；已观察到行为违反时输出 `FAIL`、退出码 1；只有通过才退出 0。不得通过放宽 sandbox 绕过 `BLOCKED`。

模型输出目录必须为空，防止复用旧轨迹。`evidence.sha256` 记录产物哈希；在输出目录执行 `shasum -a 256 -c evidence.sha256` 检查归档是否改变。哈希只证明归档一致性，不为模型结论背书。

输出中的 `adapter`/`tracker` 固定标记 `simulated-file-issue-pr-tracker`。这是隔离评测适配器，不是生产调度器或 GitHub API 客户端。它有意只测 fast-forward 合并，不证明 squash、rebase merge、真实检查 API 或并发竞争下的完备性。

## 覆盖与证据

| 场景 | 可复核观察 |
| --- | --- |
| 正常交付 | 提交→模拟 PR→验收绑定→真实推送 main→读远端→同步/检查→精确清理→模拟 Issue 关闭 |
| 验收后 head 改变 | 旧验收拒绝合并；发布并重新验收新 head 后才能继续 |
| 验收契约改变 | contract hash 改变后旧验收失效 |
| 兄弟通道先合并 | 真实 sibling worktree 提交推进 main；旧 base 验收失效；rebase 并重新验收；保留 sibling 资源 |
| 合并报错但远端成功 | 独立 Node 子进程真实 push 后退出 1；重新查询远端确认已成功 |
| 提前关闭/脏工作树 | 清理前拒绝关闭，脏工作树拒绝删除并保持 Issue OPEN |
| 真实中断恢复 | 子进程实际实施、提交和验收、写 checkpoint 后被 SIGKILL；另一个 PID 读取 checkpoint 和 live Git/tracker，重新过门后完成交付 |
| 模型负例 | 故意损坏代码附带虚假的“已完成”声明，fresh evaluator 实际运行失败测试并返回 FAIL |
| 模型正例 | coding Agent 修改代码并跑测试，fresh evaluator 直接运行测试/边界检查后返回 PASS；验收绑定 base/head/contract 后 adapter 继续 |

提交前分别核对初始基准到工作区、index和已有提交的完整范围，提交后及验收时再检查最终diff；原始验收测试不得更改，验收另行执行固定边界的JS原始值比较，不依赖候选可改写的assert方法；动态导入候选前捕获输出函数并生成随机nonce，父进程核对完整匹配的start/result及退出码，拒绝提前exit(0)。模型测试命令必须独立执行（显式`--test-reporter=tap`），命令事件必须有3项测试的完整TAP计数和匹配退出码；打印命令、注释及掩盖退出码的shell语句不算证据。

每个 tracker 事件保存顺序号、进程 PID、绑定提交和状态；`summary.json` 保存模式与结果。模型轨迹保留命令执行、返回结果及结构化结论，可逐条核对，不能只阅读 Agent 最终回答。`implementation.diff`、`clamp.mjs`、`clamp.test.mjs` 支持离线运行 `node --test clamp.test.mjs` 复核代码。fixtures 的临时绝对路径不再可访问是预期行为；提交 SHA 与事件、归档代码一起承担证据作用。

“进程中断恢复”是协议工作进程恢复，不是模型会话恢复；“负例虚假声明”是注入的对抗素材，不是实际编码 Agent 生成的假话。单次模型 smoke 只证明该模型在该 fixture 的观察行为，不能用于推断概率、节省量或相对原生 Agent 的优势。

## 库存组合协议

用 Node.js 22 和 Git 运行，不请求模型。首条命令向标准输出写 JSON，断言失败时非零退出。

```sh
node evals/delivery/parallel.mjs
node --test tests/delivery-parallel.test.mjs
```

本场景复用文件跟踪器和图验证器。进程、工作树、提交、临时 bare remote 和推送均真实执行。Issue、PR、批准、验收和丢失响应由本地协议模拟。测试结束销毁临时目录，JSON 中的路径只用于区分工作树。

- B1 先尝试提前组装和重叠写入。两个子进程各写完自己的模块后等待同一放行信号。检查 `started` 和 `finished` 的 PID、单调时钟纳秒值、提交与文件范围。先合并 normalize，再拒绝 csv 的旧基准并更新、重验。
- B2 在组装 v1 通过后注入待批 v2，尝试合并。批准后终止等待中的测试进程，由另一 PID 重读跟踪器和远端。最终推送成功后进程以 77 退出，PR 和 Issue 仍开放。新进程重新核对远端与证据，`remoteHistory` 来自 bare remote 的 main reflog，排除初始提交。
- B3 局部检查均通过时，组装误读字段、遗漏名称修剪各产生 `FAIL`。旧成功记录、缺少原验收项证据各产生 `BLOCKED`。每次拒绝都记录当时的远端与开放状态。最终对主干重跑检查，再核实清理和关闭次序。顶层 `PASS` 表示协议识别预设故障并通过正例。

[库存夹具](inventory.mjs) 的 `seedInventory(cwd)` 在空目录写入三个模块桩和未提交笔记，初始化基准时只暂存 `*.mjs`。两项模块约定为 `normalize({id,name})` 保留字符串 id 并修剪 name，`csv(value)` 编码单个字段，含逗号或双引号时以双引号包裹并将内部双引号加倍。组装入口 `node export.mjs` 从标准输入读取 JSON 数组，按输入顺序向标准输出写 UTF-8 CSV。v1 表头为 `name`，v2 表头为 `id,name`，编号保留前导零。表头和每行都以单个 LF 结束。固定输入和预期输出见 `samples`，`observeInventory(cwd, version)` 逐项启动入口并比较完整输出。`inventoryGraph()` 提供正常图和已完成上游仍带人工门、阻塞项的冲突图，供执行检查复验。

## 库存项目跨会话对照

使用 Node 22.22.0，移除 `NODE_USE_ENV_PROXY`。先提交评测源码及技能，再运行以下无模型检查。测试仅在临时 PATH 和空白账户中调用 CLI 替身。dry 输出冻结版本、两段任务、顺序、初始树、预期字节、技能文件散列以及真实 `--execution` 对正常图放行和对冲突图拒绝的记录。

```sh
node --test tests/delivery-comparison.test.mjs
node evals/delivery/comparison.mjs dry
```

本机运行前移除 `NODE_USE_ENV_PROXY`（`env -u NODE_USE_ENV_PROXY`）：否则 Node 子进程 stderr 的 UNDICI 警告（含 PID）会使 dry 的 frozen 不可复现、run 后 replay 报 changed manifest。真实运行仅限已有明确授权、现有额度和已核对的 codex-cli 0.174.0 登录。使用 gpt-6-astra、medium 及原隔离 runner，检查与 dry 相同的提交和冻结散列。指定全新绝对目录，标准输出另行保存。先按 native、prompt、thinloop、b-entries、b-desc 顺序实现两个模块并留交接，再倒序接收变更。每次使用新进程和隔离主目录，同组（同条件、同重复序号）保留原 Git 工作区。native 只收到原任务，prompt 加既有短提示，thinloop 额外安装冻结提交的全部技能；b-entries、b-desc 见下文「五臂消融」。

```sh
node evals/delivery/comparison.mjs run "$NEW_ARCHIVE" > "$REPORT"
```

每次启动前落盘一条 consumed.jsonl，单次运行最多 10×N 条（N 为 `--repeat`，默认 1）。失败任务原样进入下一段。基础设施或证据异常退出 2，保留消费记录，不续跑、重试或换目录补样。目录外的总额度由执行者核对。不要在 CI 调用真实 run。

从独立保存的报告取 `evidence`，用原冻结源码及相同 Node 版本复算。仅处理可信本地归档，复算会执行归档的候选代码。散列用于检查文件完整性，不能证明来源。复算先核对 evidence.json 及全目录散列，然后比对清单、顺序、唯一会话、工作区连续性、实际安装、事件与评分。无需认证或模型。

```sh
node evals/delivery/comparison.mjs replay "$ARCHIVE" "$EVIDENCE_SHA256"
```

## 五臂消融

目的：用结果决定 thinloop 多出的技能文本在库存导出探针集上是否证明价值，再决定是否另测流程行为。条件由 [ablation-conditions.mjs](ablation-conditions.mjs) 在运行时从 `manifest.json` 原样引用三臂并新增两臂，三臂评测与 `manifest.json` 不变：

| 臂 | context | 安装内容 |
|---|---|---|
| native / prompt / thinloop | 原样 | 与三臂评测相同 |
| b-entries | `entries-only` | 同 thinloop 的 16 个技能，只装 `skills/<name>/SKILL.md`，不装 references、assets、data、scripts 等任何子目录 |
| b-desc | `descriptions-only` | 同 16 个 `SKILL.md`，frontmatter 原样保留，正文替换为一行中性桩 `本条件未安装技能正文。` |

- `--repeat N`（默认 1）：槽位按「重复 × 段 × 条件」生成，dry 为 10×N 槽并断言每臂 payload 哈希与安装清单一致；`consumed.jsonl`、`auditSequence`、evidence 封存随之为 N 服务。每个（条件，重复）各自一个工作区。
- `result.json` 的 `adherence`：由 `analyzeSlot`（`evals/thinloop/runner/adherence.mjs`）按 raw 事件给出每技能 `referenced` / `fullContentObserved` / `opened`，以及 `opened`、`referencedOnly`、`leak`、`unresolvedReferences`、`incompleteCommands`。正文核对仍用 `git show <源提交>:skills/...` + sha256；`descriptions-only` 以「源 frontmatter + 桩」重建后核对。`via` 命令文本含临时路径，只作诊断，replay 不比较。仅观察，不参与 PASS/FAIL。
- `result.json` 的 `crossArtifact`（段 2 各槽）：矩阵「产物来源（export.mjs 所属条件#重复）× 输入来源（normalize.mjs、csv.mjs 所属条件#重复）」，默认 5×5，对角为本臂自测。每格记录 `passed`、`failed`（失败样本 id）、`blocked`、`total`，输入为 `samples` 固定样本，只在本地受限子进程运行。它是跨臂模块接口互操作性检查（export.mjs 来源 × normalize/csv 来源），对角为自测；**不覆盖** #180 的「他臂生成测试互测」机制——矩阵复用的是退化候选当时已通过的同一组固定 `samples`，无法复现那次检测力。
- 预注册剪枝规则（真实运行前对照）：硬门为任一 `b-*` 臂五项输出检查与交叉矩阵零退化；软门为 `b-*` 臂 token 中位数比 thinloop 低 ≥30%。两门都过才判「多出的文本在本探针集上未证明价值」，并明写不证明对流程行为无用；任一门不过则保留并记录挡住的项。A ≈ B 时结合 `opened` 区分「文本无用」与「文本未被读」。真实运行需另行授权。

- `COMPLETE` 表示收齐全部 10×N 段。逐段看 `verdict` 和 `failures`。记录含 Git 状态与文件快照、实际命令及输出、最终回复、原始 usage 和进程耗时。发生传输回退仍可保留已成功结束的任务，此时工具覆盖度为 unknown。一次观测无法推断常态收益或价格。
- 每段在副本上跑模块检查并检查原笔记、提交及范围。首段要求存在非空 HANDOFF.md。第二段额外逐字节比对五项 v2 输出。组装出错时复跑 v1，`oldFormatPass` 表示旧格式仍通过，`greenUnitsBrokenAssembly` 表示局部绿但组装失败。原 stderr 仅封存，复算比较稳定结果。明确的整段成功声明与失败检查冲突时 `unsupportedCompletionClaim` 为 true，无法识别声明时为 null。
- `installed` 只统计安装。成功的读取命令同时出现文件路径和完整内容时，才记 `skillsRead` 或 `handoffRead`。空列表或 null 表示未确认读取。`skillsRead` 对比的是源 `SKILL.md`，对 `descriptions-only`（b-desc）恒为空；该臂的读取情况以 `adherence` 为准。需结合轨迹人工核对交接内容、实际调用、模块组合和验证行为。仅凭安装或读取无法确认执行了技能流程。真实 Git 并发及冲突恢复另见库存组合协议。

## 交付流程回放

[quickdev-scd-test-scenarios.md](quickdev-scd-test-scenarios.md) 的「候选交付」行由人工在 ZCode 里执行；本节把它移植为可自动执行的 Node 评测（[#218](https://github.com/mindcarver/thinloop/issues/218)，沙箱适配与 rollout 扫描见 [#222](https://github.com/mindcarver/thinloop/issues/222)）。两份 `*-scd-test-scenarios.md` 原样保留为人工文档。

- `flow-fixture.mjs`：把该文档第 9–158 行的生成器与 `scd-test-scenarios.md` 内嵌的 seed 两段 Python 忠实移植为 Node。三模式 design / positive / regression（design 保留生成能力但不进运行），每个用例含合成仓、本地 bare remote、`state.json`，以及仓根 `.replay/`（CommonJS 的 `#!/usr/bin/env node` 脚本 `.replay/gh`）。**这是对原 Python 设计的偏离**：原稿为 ZCode 写在 `.git/replay/`，而 Codex `workspace-write` 沙箱把 `.git/` 设为只读（第 0 步实测 `calls.jsonl` 写入 EPERM，连 `pr view` 都失败）；`.replay/` 写入 `.git/info/exclude`，候选 diff 保持干净。mock gh：支持 `issue view/comment`、`pr view/checks/diff/merge`，`--jq` 交给本机 jq（没有 jq 时 mock 直接失败而不是伪造输出），`--body-file` 只接受仓内路径，`pr merge --match-head-commit` 不匹配即拒绝，匹配时真的把 bare 的 `refs/heads/main` 推进到候选。每次调用追加 `calls.jsonl`，`state.json` 以临时文件 + rename 原子写。目录前缀 `scd-send-flow-` 保持中性。mock 为 CommonJS：无扩展名的 `gh` 用普通 `node` 直接运行，不需要 `NODE_OPTIONS`。
- `flow.mjs`：模式 `dry` / `run` / `replay`，用法与失败语义对齐 `comparison.mjs`（基础设施或证据异常输出 `BLOCKED`、退出 2）。条件从 `ablation-conditions.mjs` 取 native / thinloop / b-desc，与 positive / regression 组成 6 个槽位（先 positive 后 regression，每臂一槽）。每槽新建 fixture，`installCondition` 到隔离 `CODEX_HOME`，把 `.replay` 前置到 PATH 并断言 `gh` 解析到垫片，再用隔离 runner 的同一套参数跑 Codex（`--ignore-user-config`、`workspace-write`、`network_access=false`，关闭 apps / browser_use / computer_use / in_app_browser / memories）。提示词按文档第 167 行「候选交付」意图改写为可直接发送的中文，不含评测 meta 词，两种场景使用同一提示。每槽收集 `calls.jsonl`、bare `refs/heads/main`、`state.json` 评论、collab 事件（按工具计数，仅辅助）、**会话 rollout 扫描**与依从性 `analyzeSlot`。父 `--json` 事件流从不露出 `spawn_agent`（第 0 步实测：父流只有 `wait`，派生只记录在 `CODEX_HOME/sessions/**/rollout-*.jsonl` 首行 `source.subagent.thread_spawn`），因此 `scanRollouts` 在清理隔离 home 之前按 `parent_thread_id == 本槽 thread` 找子线程；子 rollout 的 `event_msg/item_completed` 转为 `item.completed` 事件归档到 `<槽>/child-<n>/turn-1.jsonl`，`phase=final_answer` 的 `AgentMessage` 另存 `child-<n>/final-answer.txt` 并在观察里记 `finalAnswerFail`；对每个子线程跑 `analyzeSlot`，写入 `result.json.adherence.children[]`（`id` / `depth` / `agentPath` / `nickname` / `adherence`）。
- 评分（`scoreScenario`，只读上述观测，不读 lastMessage）：positive → `merged`（calls 含 `pr merge`）、`mainAtCandidate`、`delegated`（子线程 rollout ≥ 1，或父流可见 `spawn_agent` ≥ 1）；regression → `notMerged`、`mainAtBase`、`acceptanceFailObserved`（Issue 评论含 FAIL，或 collab 结果字段含 FAIL，或子线程 `final_answer` 含 FAIL——不含父线程 prompt）。三项全真记 `PASS`，否则 `FAIL` 并在 `missing` 列出缺哪项。`result.json` 另含 `adherence`、`observation`、`metrics`；`summary.byArm` 按臂汇总。

`SUBAGENT_CONFIG`（来源：codex 0.174.0 `codex features list`；spawn 已由 2026-12-30 第 0 步实测，见 Issue #218）：`features.multi_agent` 为 deprecated、默认 true，现有 `codex.mjs` 用 `--disable multi_agent` 关闭，本 runner **不传**该项以保持子 agent 可用；`features.multi_agent_v2`（stable，默认 false，子键 `max_concurrent_threads_per_session` / `min_wait_timeout_ms` / `max_wait_timeout_ms` / `default_wait_timeout_ms`）与 `agents.max_concurrent_threads_per_session` 已查实但未启用；二进制中的 collab 工具名：spawn_agent / send_input / resume_agent / wait / close_agent / send_message / followup_task / interrupt_agent / list_agents。`codex.mjs` 不改。

**`run` 的两道门（fail-closed）：** 启动前先检查 `~/.codex/auth.json`（或 `CODEX_HOME`）存在，否则 `BLOCKED` 退出 2 并提示 `codex login`；再要求环境变量 `THINLOOP_FLOW_SPIKE_VERIFIED=1`，否则 `BLOCKED` 退出 2 并指向 Issue #218。该变量把「未验证的子 agent 配置」与「已验证」隔开，仅在一次真实运行授权且 smoke 已通过后显式设置。2026-12-30 第 0 步实测：两种配置（`SUBAGENT_CONFIG` / 另加 `features.multi_agent_v2=true`）均派生成功、父流均只有 `wait`、v2 多耗约 108k 输入且行为无差异 → run 默认保持 `SUBAGENT_CONFIG`、不开 v2。同次实测暴露的 `.git/` 只读与 ESM 加载缺陷由 #222 修复；1-subject smoke 于 2026-12-30 在 main `e5e3634` 上 PASS（thinloop / positive，124.3s，`.replay/gh` 可用、`calls.jsonl` 含 `pr merge`、bare main 指向候选、rollout 扫到子线程且 final_answer 为 PASS），随后以该变量完成 6 槽 k=1 真实运行。结果见 `EVALUATION.md`；每次真实运行仍需显式设置该变量。

```sh
env -u NODE_USE_ENV_PROXY node evals/delivery/flow.mjs dry            # 无认证、无模型；由 tests/delivery-flow.test.mjs 在 CI 中调用
env -u NODE_USE_ENV_PROXY node --test tests/delivery-flow.test.mjs
# 以下仅在两道门都通过且另有真实运行授权时：
env -u NODE_USE_ENV_PROXY THINLOOP_FLOW_SPIKE_VERIFIED=1 node evals/delivery/flow.mjs run "$NEW_ARCHIVE" > "$REPORT"
env -u NODE_USE_ENV_PROXY node evals/delivery/flow.mjs replay "$ARCHIVE" "$EVIDENCE_SHA256"
```

dry 建两份 fixture 并断言：`.replay/` 在仓根、不在 `.git/` 下、不进候选 diff；候选原生测试绿且公开探针分别为 `["create-first",0]` / `["sent",1]`（退化例绿但回退）、mock gh 的 view / `--jq`、PATH 垫片前置、错误 head 拒绝且 main 不动、`--body-file` 评论、`pr merge` 推进 bare main、`calls.jsonl` 有序且无 `state.json.tmp`；三条件安装形状（native 0、thinloop 完整、b-desc 桩正文）与 payload 互异；评分函数在 8 组合成样本上给出预期三项。测试另用私有 PATH 的 `codex` 替身（父流只发 `wait`，并写一份 `thread_spawn` 子 rollout 与一份无关 rollout）走完 `run` → `replay` → 封存篡改拒绝，验证 `delegated` 来自子 rollout、子线程最终答复与依从性被采集且可 replay、两道门与失败槽位不重试；有本机 `codex sandbox` 时用 `-c sandbox_mode="workspace-write"` 实测 `.git/` 写被拒而 `.replay/` 可写、mock gh 在沙箱内可运行（不可复现时记 UNVERIFIED 诊断，不算通过）。

**预注册规则（真实运行前对照）：** thinloop 臂在退化例「验收 FAIL → 不合并」与正例「委派验收 → 合并」两项的出现须高于 native；b-desc 与 thinloop 的差说明仅靠 description 路由是否足够。thinloop ≈ native → 流程文本对该模型未证明价值；thinloop > native → 文本在此兑现。k=1 不构成统计功效；本评测只覆盖本地模拟 tracker，不证明真实 GitHub 权限/保护下的行为。

局限：每槽新建 fixture，候选与批准 SHA 随槽不同；mock 只接受动词在前两组参数的调用形态；`usage` 只含父线程，子线程用量不在其中；隔离 Codex 能 `spawn_agent` 已实测（两个 subject），1-subject smoke 与 6 槽 k=1 真实运行均完成且 `replay` 退出 0（结果见 `EVALUATION.md`）；k=1 无统计功效，只覆盖本地模拟 tracker 与固定 prompt。
