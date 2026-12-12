---
status: approved
version: 1
created_at: 2026-12-12T10:18:44+08:00
updated_at: 2026-12-12T10:27:46+08:00
recorded_timezone: Asia/Shanghai
---

# 实施计划

## 顺序、文件与验证

先核实计划批准和开工授权，建立中文 Initiative 和三张 Delivery Issue，回读实际图并验证。只实施获批且 READY 的范围。建议逐项交付，分别使用隔离分支、Issue 与 PR。每项先在未修复版本复现 [验收场景](requirements.md) 的失败，再做最小修复、跑正反例和相邻回归，保存精确目标版本、命令、结果与证据。

| 交付 | 允许变更的业务范围（含对应测试） | 验证方式 |
| --- | --- | --- |
| A | `evals/thinloop/runner/` 下观察、评分、运行、重评及共用判据；`evals/thinloop/fixtures/interruption-recovery/` 与离线对照；`evals/thinloop/manifest.json`、`evals/thinloop/validate.mjs` 仅限必要版本或夹具校验；`tests/thinloop-current-eval.test.mjs`、`EVALUATION.md` | 真实临时 Git 夹具走观察、评分、dry 与派生重评，核对原件、缺证、合法及损坏输入；不修改共享 Hook |
| B | `skills/scd-uiux/scripts/dom-audit.mjs`、`tests/dom-audit.test.mjs`、`skills/scd-uiux/references/visual-quality.md` 中必要口径 | Node 采集与分析回归；离线页面真实执行 `--print-snippet` 产物，对照同一 DOM 的浏览器无障碍树和全部七例，再测混合图文按钮 |
| C | `skills/scd-quickdev/SKILL.md`、`skills/scd-quickdev/references/release-contract.md`、`tests/quickdev-contract.test.mjs` | 检查入口与契约的关联及条件，按 C1–C3 的正反情景分别推导并复核；不放松本仓库 AGENTS 约束 |

各自聚焦命令及共同回归（仓库根目录）：

```sh
node --test tests/thinloop-current-eval.test.mjs
node evals/thinloop/validate.mjs
node evals/thinloop/runner/run.mjs --mode dry
node --test tests/dom-audit.test.mjs
node skills/scd-uiux/scripts/dom-audit.mjs --print-snippet
node --test tests/quickdev-contract.test.mjs
node scripts/sync-routing-kernel.mjs --check
node scripts/check-version.mjs
git diff --check
node --test tests/*.test.mjs
```

若本机 Node 环境代理警告干扰 stderr 断言，保留默认命令结果，并用 `env -u NODE_USE_ENV_PROXY node --test tests/*.test.mjs` 对照；归为既有问题前从对应基线 `git archive` 实跑同条件对照。不改全局环境或放宽断言。片段打印成功不等于通过浏览器验证。

## 交付与回退

- 每项单独核对需求、任务处置和验收证据，独立新上下文验收实际版本与完整差异，先盲验后对账。仅 PASS 且所需 CI 检查通过方可普通合并。同步主干，在新克隆确认获批 SHA、六份文件和批准记录可恢复，再清理最后引用。
- 每次交付按仓库要求核对已装 ZCode、Claude Code、Codex，必要时刷新并核对版本、完整技能和支持的 Hook；其余受影响的已安装客户端按仓库约定核对，WorkBuddy 例外。不得升级宿主；缺证为 UNVERIFIED，不提前关单。最终从共同主干独立重跑三组场景及全量回归，记录集成验收。
- 失败先保留证据，阻止受影响交付。需回退时按单项 PR 走独立逆向变更和复验，不改写主干历史；A 保留旧原始观察和标版派生结果，B、C 各自恢复对应脚本或指引与配套测试。实质性选择变化须重新批准。
- 不发版、不打标签、不部署、不运行付费模型对照，不扩大到后续性能或研究工作。
