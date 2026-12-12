# QuickDev 精简成对评测

只比较显式调用后的局部行为，不测自然语言自动路由、不测模型自主操作完整 GitHub 交付链。
冻结方案见 [Issue94](https://github.com/mindcarver/thinloop/issues/94)：三类 fixture、两次重复、两种 QuickDev 载荷，共12个真实 subject。

- `definition.json` 固定旧 QuickDev 提交、其余11个 Skill的公共提交、CLI/model/reasoning、同一局部授权 prompt 和交错顺序。只替换 QuickDev 载荷。
- 候选先提交，`--candidate` 必须是完整 SHA。全部文件逐项 SHA-256；入口与总载荷 bytes/chars 和真实 Token 分开记录。
- 每对最多两个并发进程，只交错启动顺序；这不是串行 A/B 与 B/A 的顺序平衡。Subject的 HOME、仓库、轨迹目录只用随机ID，条件标签保留在外部 manifest/results，不写入模型上下文。
- 隔离 HOME 只临时复制现有 Codex 认证，复用现有 runner 的 `--ignore-user-config`、禁工具网络/浏览器/多Agent和workspace-write；不改全局配置、安装或认证。临时认证在finally清理。
- 两臂均明确授权本地fixture实施，禁止外部Issue/PR、分支/工作树、提交和其他Agent。这是用户批准的局部例外，不能把结果当成完整外部交付契约的成功率。

```sh
node evals/compact/run.mjs --mode dry --candidate <frozen-commit-sha>
# PATH应选择已冻结的Codex CLI 0.153.0；不安装/升级CLI。
node evals/compact/run.mjs --candidate <frozen-commit-sha> --pairs 1 --output /absolute/evidence/directory
# 首pair验证格式、实际完整读取QuickDev、usage和直接行为结果，再继续同一归档：
node evals/compact/run.mjs --candidate <same-sha> --pairs 6 --output /same/evidence/directory
```

续跑只读取完整配对，不重跑已保存样本；若定义或载荷变化，原目录拒绝继续，必须保留原始失败记录并新建归档。出现基础设施BLOCKED，或baseline通过而candidate失败，停止后续配对，先诊断并修复/回退相关精简后重测。

生成汇总：`node evals/compact/report.mjs /absolute/evidence/directory`。正式归档的 `evidence.sha256` 可用 `shasum -a 256 -c evidence.sha256` 核对；重新生成报告后需要重新封存对应hash，不能把旧清单当新报告的证明。

`observations/`保存原生测试、隐藏行为、范围/脏改动、恢复状态和已修复评分器结果；`traces/`保存完整脱敏命令轨迹和最终回答、安装文件hash及diff；`results/`记录完整入口实际stdout读取证明、真实usage、已知工具项/command_execution事件次数和unknown覆盖（单条shell内多个子命令仍是一条事件）。可用`evidence.json`逐文件核对归档。

未报告的cache/reasoning字段保持null；known工具计数不把未知事件推算为零。完成声明评分只识别明确整体声明，其他情况为unknown。没有价格来源，成本始终null。三个小fixture各两次不能支持统计显著性、通用节省比例或完整交付增益。原生Git/模拟tracker交付回归另见 [delivery](../delivery/README.md)。

## 第二阶段 · #169

独立入口使用基线 `059896691de26c6ad9082a993a06462327bef8a9` 和候选完整提交的全部技能，限制差异为批准的 QuickDev 入口及三份参考、Execute 入口、Test 验收参考。沿用上文局部授权和隔离方式，评分为 v2。三个任务各跑 AB 和 BA，串行执行。先在包含 #169 的评测树冻结工具，保留该树用于复算。示例中的 `CANDIDATE` 是候选完整 SHA，`OUT` 是同一个空的绝对路径，名称中不含条件标签。

```sh
node evals/compact/phase2.mjs --mode dry --candidate "$CANDIDATE"
# 确认已有额度、CLI 0.174.0、gpt-6-astra / medium 和原 runner 的 priority 可用后才实测
node evals/compact/phase2.mjs --mode run --candidate "$CANDIDATE" --pairs 1 --output "$OUT"
# 检查首对使用量、完整入口读取和原生、隐藏、范围、提交证据均有效
node evals/compact/phase2.mjs --mode run --candidate "$CANDIDATE" --pairs 6 --output "$OUT"
node evals/compact/phase2.mjs --mode report --candidate "$CANDIDATE" --output "$OUT" --review "$OUT/review.json"
```

dry 只准备三题并冻结输入，不读取认证，不产生模型指标。真实调用在执行前保留名额。同一归档仅有 00–11，每个名额限一次，失败即停。保留异常原件，缺档、混版、散列冲突时停止，不要通过新建目录补跑。总预算跨目录仍为 12 次。复算检查每次的 evidence.json、安装清单、任务初态、v2 评分与命令轨迹。请勿公开本地原件。

`comparison.json` 中的 rows 按启动顺序列出逐题原值和命令，spread 为每题两轮两臂的最小值和最大值。完整六对全过才计算每项降幅（基准合计减候选合计，再除基准合计）。Token 只相加 input 和 output。缓存和推理分列。耗时为单次 subject 进程墙钟毫秒。缺证、零分母对应项保留 null，金额始终为 null。complete 仅指十二项行为通过且匹配，不能据此宣布全部目标达成。

重复调查需人工逐行检查每个任务的 `traces/<id>/turn-1.jsonl`。同一角色、上下文、输入版本下，前一次已完整成功且无新问题，同目的同范围的额外读取、调查或验证每次计一项。按命令中的实际操作辨认目标和语义，排除局部补读、失败重试、改后复查、必要刷新、独验和规定复跑。不同命令须说明等价依据。审阅记录按 rows 的 id 填写，例如

```json
{
  "<id>": {
    "complete": true,
    "reason": "逐项核对命令和结果，其余操作是新增覆盖或修改后的复查",
    "duplicates": [{"first":"item_1","again":"item_3","target":"src/clamp.mjs","reason":"连续完整读取同一未变文件"}]
  }
}
```

完整复核后没有重复时用空数组。无法判断时将 complete 设为 false。缺审阅或轨迹覆盖未知则重复指标为 null。工具校验事件顺序、任务内命令 ID、退出状态和重复标记，语义与上下文由复核者判断。带审阅的复算结果另写入 reviewed.json。小样本只描述本次局部任务，不外推至完整交付。
