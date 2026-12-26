---
status: approved
version: 1
created_at: 2026-12-26T17:32:58+08:00
updated_at: 2026-12-26T17:34:55+08:00
---

# 开发治理与交付可靠性

L2，基线 f3185e83dd30be644c04e003d79911e83631ab6b，沿用仓库既有技能和协议。对应本轮已展示的六模块及 D1–D4，用户要求“直接全部完成”。本地计划固定同一范围，记录不倒填用户确认时间。无新产品 PRD、网页或共享持久化服务。

[验收](requirements.md) · [实现边界](architecture.md) · [使用方式](ux.md) · [实施](implementation.md) · [决策](decisions.md)

## 交付图 r1

- D1 `resources` 任务资源登记与安全回收。只读盘点当前仓库，区分本任务、历史残留和应保留项。核实准确路径和分支、提交可达性、独有内容、证据、占用与授权后由负责人执行，逐项复查。
- D2 `coordination` 并行隔离与安全恢复。复用 D1 资源记录，派工前查重，核对运行资源的写入目标，超时先核作业与外部效果，再决定是否由唯一执行者续跑。
- D3 `evidence` 交付真实性和回收审计。消费 D1 检查结果和 D2 交接记录，区分执行声明与实证，确认当前候选、实际入口、交付和清理。
- D4 `replay` 七类事故回放与集成复验。在隔离样例中复核 D1–D3 的真实入口和判定边界，保持上下文与既有质量约束。

D2 需要 D1 的登记事实，D3 需要前两项的核验和接管结果，D4 对三项执行组合验证。图中编号建单后绑定，实时状态以 Initiative 为准。

```json
{
  "schemaVersion": 1,
  "revision": 1,
  "nodes": [
    {
      "id": "resources",
      "issue": null,
      "contract": "planned",
      "delivery": "open",
      "humanGate": "clear",
      "dependsOn": [],
      "blockers": [
        "待建单"
      ]
    },
    {
      "id": "coordination",
      "issue": null,
      "contract": "planned",
      "delivery": "open",
      "humanGate": "clear",
      "dependsOn": [
        "resources"
      ],
      "blockers": [
        "待建单"
      ]
    },
    {
      "id": "evidence",
      "issue": null,
      "contract": "planned",
      "delivery": "open",
      "humanGate": "clear",
      "dependsOn": [
        "resources",
        "coordination"
      ],
      "blockers": [
        "待建单"
      ]
    },
    {
      "id": "replay",
      "issue": null,
      "contract": "planned",
      "delivery": "open",
      "humanGate": "clear",
      "dependsOn": [
        "resources",
        "coordination",
        "evidence"
      ],
      "blockers": [
        "待建单"
      ]
    }
  ]
}
```
