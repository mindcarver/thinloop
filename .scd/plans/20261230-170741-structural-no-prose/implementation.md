---
status: approved
version: 1
created_at: 2026-12-30T17:10:08+08:00
updated_at: 2026-12-30T17:10:46+08:00
recorded_timezone: Asia/Shanghai
---

# 实施计划

## 目标与范围（已选选项：1A、2A、3A、L1 标准）

借鉴“重复错误下沉结构、清理冗余散文”的工程思想（不复制外部原文，使用 Thinloop 中文契约术语），完成 Issue #226 的治理契约与确定性检查升级。

### 修改文件清单
1. `skills/scd-agents-rules/SKILL.md`
2. `skills/scd-agents-rules/references/rules-contract.md`
3. `skills/scd-agents-rules/assets/rules-block.md`
4. `skills/scd-maintenance/SKILL.md`
5. `skills/scd-maintenance/references/audit-contract.md`
6. `skills/scd-maintenance/references/repair-contract.md`
7. `skills/scd-maintenance/scripts/collect-signals.mjs`
8. `skills/scd-evolve/references/diagnosis-contract.md`（选项 1A：仅补 2 行路由防堆散文约束）
9. `tests/agents-rules-contract.test.mjs`
10. `tests/maintenance-contract.test.mjs`
11. `tests/evolve-contract.test.mjs`

### 明确不做（选项 2A）
- 不改 `AGENTS.md`、`skills/scd-quickdev/references/release-contract.md`、`config/routing-kernel.json`、`tests/fixtures/zcode/*.json`、`README.md`；
- 不新增顶级 Skill（保持 `skillCount=16`）；
- 不另造盲评消融框架（直接引用 `evals/delivery/comparison.mjs` 与 `evals/delivery/ablation-conditions.mjs`）；
- 不执行真实 LLM 消融评测，仅在契约中引用入口。

## 验收矩阵与顺序

| 验收 ID | 级别 | 要求 | 验证 |
| --- | --- | --- | --- |
| A1 | P0 | `scd-agents-rules`：2 次成类归并、四级优先修复 + 记录为何未选更高层、历史违例证红门禁与本地/CI 同命令、禁止在检查旁保留重复散文、例外三要素 | Red Mode（先红后绿）+ `tests/agents-rules-contract.test.mjs` + 独立验收 |
| A2 | P0 | `scd-maintenance`：Agent 散文审计聚焦路径、字节前后对照、逐条 claim 三分法、耦合测试检查、检查证红后删重复散文、无真实执行代码禁删安全/运行护栏、盲评消融前置引用 `evals/delivery/comparison.mjs` 与预注册门槛、短单文件免消融出口 | Red Mode + `tests/maintenance-contract.test.mjs` + 独立验收 |
| A3 | P0 | `collect-signals.mjs`：只读扫描 `AGENTS.md` 标记块（`无（待提升）`、缺 `强制：`、过期例外，合法/未过期零误报，缺失文件或标记块安静跳过，不扫块外）；支持 `--today YYYY-MM-DD` / `options.today`；`inventory.documentationBytes` | Red Mode + 夹具单测 + 真实仓库运行核对 `AGENTS.md:62` 与 `documentationBytes` |
| A4 | P1 | `rules-block.md` 与 `AGENTS.md` 既有行格式正则兼容 | `tests/agents-rules-contract.test.mjs` 回归 |
| A5 | P1 | `scd-evolve` `diagnosis-contract.md` 仅补 2 行路由防堆散文，保留 `source_run_id` 与确认门 | `tests/evolve-contract.test.mjs` 回归 |
| A6 | P2 | 路由核与 16 技能总数零漂移 | `tests/routing-kernel.test.mjs` 回归 |

## 实施顺序
1. 提交本 `draft` 计划，获取完整 SHA 后在 `decisions.md` 追加批准与开工授权事件提交（禁止自引用）。
2. Red Mode：先改 `tests/agents-rules-contract.test.mjs`、`tests/maintenance-contract.test.mjs`、`tests/evolve-contract.test.mjs`，实跑确认 A1–A3 精准失败于目标断言。
3. 最小实现全部 `skills/**` 文件变更并运行全部目标测试与 `collect-signals.mjs --root . --format json`。
4. 提交实现与测试，向主会话回报 SHA、Red/Green 证据与真实信号输出；主会话负责推送、PR、独立验收、合并与多端刷新。

## 停止条件与风险
- 若需触及 `AGENTS.md`、`release-contract.md`、`config/routing-kernel.json`、`tests/fixtures/zcode/*.json` 或新增顶级 Skill，立即停止并上报。
- 风险：`collect-signals.mjs` 扫描 `AGENTS.md` 时若正则过宽可能误扫块外或把未过期例外报为过期；通过严格限定标记块边界与固定 `--today` 夹具测试防范。
