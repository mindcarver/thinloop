# 可选跨厂商模型角色配置（`.scd/models.json`）

本文件定义消费仓库**可选**的 `.scd/models.json` 约定，用于按角色和预算档位分配模型与推理强度。该文件**不强制消费者创建**；文件不存在或字段缺失时，流程必须**平滑回退宿主默认**模型设置，**不硬编码单一宿主或厂商专属模型 slug**。

## 角色分层

| 角色键 | 用途 | 选择倾向 |
| --- | --- | --- |
| `implementation` | 方案实施、编码、测试编写与缺陷修复 | 兼顾推理质量、工具调用稳定性与上下文容量 |
| `mechanical` | 只读探索、文件定位、格式核对等机械任务 | 轻量快速、低延迟、低成本 |
| `acceptance` | Blind-First 独立验收与证据对账 | 独立新上下文、强代码与证据审校能力 |
| `crossJudgePool` | 跨厂商独立裁判池（候选数组） | 来自不同厂商的模型集合，供高风险或重点核验选用 |

## 预算档位

通过 `budgetTiers` 约定三档预算下的推理档位收放策略：

| 档位 | 适用场景 | 推理档位收放策略 |
| --- | --- | --- |
| `large` | 架构边界、高风险变更、复杂根因或跨厂商终审 | 启用高推理档位，为 `acceptance` / `crossJudgePool` 预留充分复核预算 |
| `medium` | 常规单交付功能与缺陷修复 | `implementation` 与 `acceptance` 使用均衡推理档位，`mechanical` 维持轻量档位 |
| `small` | 局部小修、只读扫描或配额受限运行 | 优先收窄 `mechanical` 与常规实施推理档位，但不得因此省略必需的独立验收 |

## 最小 JSON 示例

以下使用抽象占位符 `"<provider>/<model>"`，**不是固定硬编码模型名**；请按当前宿主实际可用且已授权的模型填写。

```json
{
  "schemaVersion": 1,
  "defaultBudget": "medium",
  "roles": {
    "implementation": "<provider>/<model>",
    "mechanical": "<provider>/<model>",
    "acceptance": "<provider>/<model>",
    "crossJudgePool": [
      "<other-provider-a>/<model>",
      "<other-provider-b>/<model>"
    ]
  },
  "budgetTiers": {
    "large": {
      "reasoning": "high"
    },
    "medium": {
      "reasoning": "medium"
    },
    "small": {
      "reasoning": "low"
    }
  }
}
```

## 跨厂商独立性硬规则

- 执行**跨厂商裁判或审计**时，裁判模型必须来自**与实施/父 Agent 不同的厂商**。
- **同一厂商的不同变体模型（如旗舰、轻量或推理变体）仍属同一厂商，不得互充跨厂商独立裁判**。
- 宿主无法提供异构厂商模型、缺少对应凭据或未配置 `crossJudgePool` 时，必须如实标明 `同厂商复核` 或 `未执行跨厂商核验`，**不得伪称异构独立**。
- 配置了 `.scd/models.json` 但指定模型不可用时，记录实际回退模型与厂商归属，再按上述规则重新标注复核独立性等级。
