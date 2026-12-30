# QuickDev 连续性契约

仅跨上下文时使用。依次选用 GitHub Issue（需求、验收、任务和交付证据）、已有架构/ADR/UX/机器契约、最后才用本地后备。只记恢复增量，不复制整个 Issue、对话、源文件或日志。

## 后备结构

复制 `assets/current-task.md` 到 `.scd/tasks/current.md`，替换全部占位符。必填 frontmatter：

```yaml
managed_by: scd-quickdev
issue: https://github.com/example/project/issues/123
status: active
updated_at: 2026-07-27T12:34:56+08:00
```

限 `active`（可继续）或 `blocked`（写明缺失权限、输入或环境条件）。保留六个非空章节：

- `## 结果`
- `## 边界`
- `## 验收条件` 引用 Issue 验收 ID
- `## 决策` 无则写“暂无”
- `## 证据` 未验证须列计划或受阻检查
- `## 下一步行动` 只写一个具体动作

决策、证据或下一步变化时更新。未完成回合结束前，确保新 Agent 仅靠 Issue、仓库和记录即可继续。合并后先把持久证据写回 Issue 或 PR，再删后备。禁止自动暂存或提交临时记录，仅窄忽略该文件、`.scd/cache/` 和 `.scd/logs/`。长程任务可选用 `node scripts/log-decision.mjs --file .scd/logs/decisions.tsv ...` 追加决策轨迹（默认不提交，短任务不需要）。

## Hook 边界

PreCompact 和 Stop 仅校验该文件中 scd-quickdev 或 scd-discovery 管理的结构与可恢复性。QuickDev 必须引用 GitHub Issue。旧 scd-dev-loop 阻止并提示迁移。缺项时补全并重触发，无法检查时警告并开放通过。Hook 不判断 Issue 正确性、证据语义或是否应建记录。
