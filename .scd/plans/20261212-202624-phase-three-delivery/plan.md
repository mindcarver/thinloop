---
status: approved
version: 1
created_at: 2026-12-12T20:26:24+08:00
updated_at: 2026-12-12T20:33:16+08:00
recorded_timezone: Asia/Shanghai
---

# 第三阶段 · 复杂项目交付能力

基线 [第二阶段共同主干](https://github.com/mindcarver/thinloop/commit/1f8b9618d848fbcc563d3f3503380d55013bded9)，Thinloop 0.25.0。本次 L2 计划六份 v1，含本索引、[需求与验收](requirements.md)、[实现选择](architecture.md)、[使用体验](ux.md)、[实施步骤](implementation.md)、[决策](decisions.md)。原始来源为用户的第三阶段路线和“进入第三阶段”。方案、图、建单、启动与实测额度已确认，见 P3-D02 和 P3-D03。

## 拟建一个中文 Initiative 和三个交付单

| 节点 | 可独立验收结果 | 验收 | 硬前置 |
|---|---|---|---|
| A · execution-gates | 执行前识别矛盾状态，需求变更与恢复后只使用有效验收 | A1–A3 | 无 |
| B · parallel-recovery | 真实 Git 下可复现并行、冲突、变更、中断及遗漏的组合场景 | B1–B3 | 无 |
| C · delivery-comparison | 以 A 的执行检查复验 B 的项目，再对照三种上下文的真实任务表现 | C1–C3 | A 和 B |

A 和 B 可并行，使用独立工作树，串行合并，后合者按新主干重验。C 消费两者实际产物。I1 最终共同主干另作独立集成复验。沿用现有仓库契约，无新产品 PRD、页面、平台服务或共享持久状态。仅图 r1 提案，建单后以 GitHub 为准。

```json
{
  "schemaVersion": 1,
  "revision": 1,
  "nodes": [
    {
      "id": "execution-gates",
      "issue": null,
      "contract": "planned",
      "delivery": "open",
      "humanGate": "clear",
      "dependsOn": [],
      "blockers": [
        "待确认与建单"
      ]
    },
    {
      "id": "parallel-recovery",
      "issue": null,
      "contract": "planned",
      "delivery": "open",
      "humanGate": "clear",
      "dependsOn": [],
      "blockers": [
        "待确认与建单"
      ]
    },
    {
      "id": "delivery-comparison",
      "issue": null,
      "contract": "planned",
      "delivery": "open",
      "humanGate": "clear",
      "dependsOn": [
        "execution-gates",
        "parallel-recovery"
      ],
      "blockers": [
        "待确认与建单"
      ]
    }
  ]
}
```
