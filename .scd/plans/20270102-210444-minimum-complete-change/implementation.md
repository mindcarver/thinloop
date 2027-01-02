# 实施、验证和交付

- created_at: 2027-01-02T21:04:44+08:00
- updated_at: 2027-01-02T21:04:44+08:00
- version: 1
- status: draft

1. 获批后追加两项授权事件，查重并绑定一个中文 Issue，隔离分支 feat/issue-<编号>-minimum-complete-change 保留计划历史。先固定验收输入、预期、反例和失败证据，再修改技能。
2. skills/scd-quickdev/SKILL.md 在提方案前引用 skills/scd-quickdev/references/engineering-practice.md §3。只在该节定义决策顺序，保留 §4 门禁。已批准的实质局限写入原有 Issue 或决策记录。
3. skills/scd-test/references/acceptance-audit.md 在独立盲测后从签名、默认值、配置、计数或生成源反查调用方与夹具。记路径、触发输入和结果；本次破坏为 FAIL，关键证据缺失为 BLOCKED。skills/scd-maintenance/SKILL.md 只在显式维护时对照记录与现状。
4. 在 evals/thinloop/minimum-complete-change/ 加独立场景与 Node 内置测试工具，EVALUATION.md 写明复跑方式。tests/minimum-complete-change.test.mjs 覆盖正反候选；在 tests/{engineering-practice,quickdev,maintenance}-contract.test.mjs 补入口契约检查。原有七题、三组和评分不变。
5. 用隔离样例观察实际调用、依赖差异、未改消费者行为、无关文件是否被修改。另由新上下文代理只看题面和待测技能试做，隐藏判据，按需求逐项复核；区分判据自测和真实试做，不推断普遍收益。
6. 运行 env -u NODE_USE_ENV_PROXY node --test tests/*.test.mjs 和仓库 CI 中的版本、路由、评测校验、干跑、交付协议与图表检查。基线归因用 git archive 导出基准复跑。
7. PR 关联 Issue，不自动关闭。核对完整差异及三本账，必需检查通过且独立新上下文验收 PASS 才合并。同步 main，按仓库规定刷新并复核已装客户端、技能与钩子，缺证不关单。
风险是规则过重、误报和试题泄漏；只追相关消费者，分离题面与验证。回退仅撤销本次变更并重验安装，不修改无关设置。
