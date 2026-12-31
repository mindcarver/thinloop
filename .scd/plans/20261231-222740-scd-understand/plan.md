# 计划索引：scd-understand 技能交付

- created_at: 2026-12-31T22:27:40+08:00
- updated_at: 2026-12-31T22:27:40+08:00
- version: 1
- status: draft

## 任务

把 poteto/how（MIT，短链 t.co/Z4sMUovCwO → github.com/poteto/how）的「代码库子系统讲解 + 架构批判」能力内化为 Thinloop 第 17 个技能 `scd-understand`，并同步路由内核、生成表面、平台能力、文档、测试与发布面。用户已在对话中选择路径 A（thinloop 治理体系交付）。

## 文档

- [requirements.md](requirements.md)：原始要求、结果定义、范围与验收场景（A1–A8）。
- [implementation.md](implementation.md)：受影响文件清单、实施顺序、验证命令与交付序列。
- [decisions.md](decisions.md)：技术决策记录与批准事件（批准后追加）。

## 分级

L1 标准：常规单功能，触及共享路由契约表面（config/routing-kernel.json 及其生成物），无权限/数据/不可逆高风险门。按需持久计划 + 精确 Git 版本批准 + 明确开工授权；关键行为（路由内核）按 P0 先红后绿。
