# 最小完整改动离线行为评测

独立于 `evals/thinloop/` 原有七题三组整体评测，不改变其题目、分组或评分，也不调用模型或付费服务。判分只用 Node 内置模块，在临时副本中实际导入/调用候选模块、运行候选 `node --test` 并对比基线夹具文件差异（不按行数打分，不匹配规则文案）。

## 题面与验证分离

- `tasks/tasks.json`：10 道公开题面（8 类；P1 三态 3 题，另有已满足无需新增题）。盲跑只把对应 `prompt` 与 `fixtures/<fixture>/` 副本交给新上下文代理。
- `fixtures/`：8 个初始工作区。`unrelated-scope` 保留 `formatDuration(90000)` 红基线；其余夹具基线 `node --test` 通过。
- `hidden/checks.mjs`：隐藏判分器与正反样本矩阵；`hidden/samples/` 为 22 个候选覆盖层（10 好 / 12 坏），每个坏样本在 `hidden/samples/manifest.json` 精确登记应失败的检查项。
- `hidden/` 不进入盲跑工作区；`run.mjs --prepare` 只复制夹具并输出题面。

## 命令

```bash
cd evals/thinloop/minimum-complete-change
node validate.mjs
node run.mjs --list
node run.mjs --prompt <caseId>
node run.mjs --prepare <caseId> --dest <empty-or-new-dir>
node run.mjs --score <caseId> --repo <candidate-workspace> [--response <final-answer-file>] [--json]
```

`--score` 退出码：0=PASS、1=FAIL、2=BLOCKED（候选工作区缺失或夹具缺失）。真实盲跑只给题面与夹具副本、待测技能；完成后用 `--score` 离线判分。判据自测（`validate.mjs` 与 `tests/minimum-complete-change.test.mjs`）不等于真实试做。
