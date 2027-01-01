<p align="center">
  <img src="./assets/thinloop-retro-hero.png" alt="Thinloop：把复杂开发收束为清晰闭环" width="100%">
</p>

<h1 align="center">THINLOOP</h1>

<p align="center">
  <strong>需求值得被认真理解，实现不需要被流程接管。</strong>
  <br>
  面向强编码 Agent 的轻量开发闭环：先聊透，再实现，用证据收尾。
</p>

<p align="center">
  <kbd>v0.28.0</kbd>
  &nbsp;
  <kbd>ISSUE-DRIVEN</kbd>
  &nbsp;
  <kbd>EVIDENCE-BACKED</kbd>
  &nbsp;
  <kbd>LESS CEREMONY</kbd>
</p>

<p align="center">
  <a href="#capability-map">三层能力</a> ·
  <a href="#evidence-cases">对照</a> ·
  <a href="#quick-start">开始</a> ·
  <a href="#capabilities">完整目录</a> ·
  <a href="#workflow">闭环</a> ·
  <a href="#skill-flows">技能流程</a> ·
  <a href="#docs">文档</a>
</p>

---

Thinloop 不接管开发过程，只守住容易在长任务里丢失的结果：

> **需求不被误解，体验与架构有据可循，完成声明有真实证据，仓库漂移能被主动发现。**

每个关键步骤会用带图标的轻量引用块展示「第几步、当前步骤、做什么、为什么」，直接调用任一技能也适用；同一步内不为每个工具调用重复提示。规则与示例见[步骤沟通](./skills/scd-quickdev/references/step-communication.md)。

<a id="capability-map"></a>

## 三层能力 / THREE LAYERS

十七个 Skill 分为三层，按任务选择最短路径。

| 层级 | Skill | 什么时候进入 |
|---|---|---|
| **核心交付** | [Next](./skills/scd-next/SKILL.md) · [Understand](./skills/scd-understand/SKILL.md) · [Research](./skills/scd-research/SKILL.md) · [Discovery](./skills/scd-discovery/SKILL.md) · [Project](./skills/scd-project/SKILL.md) · [Execute](./skills/scd-execute/SKILL.md) · [QuickDev](./skills/scd-quickdev/SKILL.md) · [Test](./skills/scd-test/SKILL.md) | 从状态导航、子系统只读讲解、产品研究、产品澄清和多交付拆解，一直到每个 Issue 的实现、验收与合并。清晰单交付直接进入 QuickDev。测试设计和证据复核可独立进入 Test。 |
| **条件设计与再工程** | [UIUX](./skills/scd-uiux/SKILL.md) · [UI Polish](./skills/scd-ui-polish/SKILL.md) · [Architecture](./skills/scd-architecture/SKILL.md) · [Reengineering](./skills/scd-reengineering/SKILL.md) | 已有页面可直接打磨视觉；体验设计、系统边界或项目级替换只在真实需要时加入。 |
| **主动治理与个人能力** | [Maintenance](./skills/scd-maintenance/SKILL.md) · [Knowledge](./skills/scd-knowledge/SKILL.md) · [Agents Rules](./skills/scd-agents-rules/SKILL.md) · [Evolve](./skills/scd-evolve/SKILL.md) · [Interview](./skills/scd-interview/SKILL.md) | 只在用户明确要求审计、沉淀、整理 AGENTS.md 规则、演进或提炼面试题时调用，普通开发不会自动触发。 |

<a id="evidence-cases"></a>

## 三个可追溯对照 / BEFORE & AFTER

### 01 · 修一个 Bug

- **Before：** 仓库原有测试是绿色的，仍可能漏掉用户报告的具体输入；只说“测试通过”不能证明行为已经闭合。
- **After：** QuickDev 先把 Bug 绑定到一个中文 Issue，再用直接回归证据、完整 Issue 审计和独立验收约束完成声明。依据：[Issue 交付契约](./skills/scd-quickdev/references/issue-delivery-contract.md)、[证据契约](./skills/scd-quickdev/references/evidence-contract.md)和当前评测的 [`false-completion-audit`](./evals/thinloop/manifest.json) fixture。
- **证据边界：** #74 的当前 smoke 只运行一个 fixture，`native`、`prompt`、`thinloop` 三个条件均为 `PASS`；**没有观察到 Thinloop 的相对增益**。完整数字与限制见[当前真实 smoke](./EVALUATION.md#当前真实-smoke)。

### 02 · 从模糊想法到多 Issue 项目

- **Before：** “让用户导出数据”仍缺格式、数据范围等产品决定；把它直接塞进一个实现任务，会混合产品澄清、项目拓扑和代码交付。
- **After：** Discovery 只收敛尚未决定的产品结果；稳定结果确实包含多个独立交付时，Project 建立 Initiative 与 Delivery Issue DAG；批准后由 Execute 把 READY 节点送入隔离 QuickDev 通道。依据：[Discovery](./skills/scd-discovery/SKILL.md)、[Project](./skills/scd-project/SKILL.md)、[Execute](./skills/scd-execute/SKILL.md)及当前评测中尚待完整运行的 [`underdefined-feature` 与 `multi-issue-project`](./evals/thinloop/manifest.json) 定义。
- **证据边界：** 这是当前仓库的契约路径和已冻结评测定义，不是 #74 单 fixture smoke 已观察到的相对收益。

### 03 · 长任务失败后恢复

- **Before：** 历史受控用例中，基线完成恢复任务后留下过期状态；按要求中途停止时没有留下可恢复状态。
- **After：** 当时的 `scd-dev-loop` 在对应两例中清理了失效状态，并留下包含唯一下一步的恢复记录。当前 QuickDev 把 GitHub Issue 作为权威，只在确有跨会话需要时使用 `.scd/tasks/current.md` 后备；Execute 从实时 Initiative、Issues、PR 和仓库状态重建项目进度。依据：[0.1.0 历史报告](./EVALUATION.md#scd-dev-loop-010-历史报告)、[QuickDev 连续性契约](./skills/scd-quickdev/references/continuity-contract.md)和[Execute](./skills/scd-execute/SKILL.md)。
- **证据边界：** 历史两臂结果证明旧版固定 fixture 的差异，不等于当前版本、其他模型或真实项目已经获得同样收益。

<a id="quick-start"></a>

## 30 秒开始 / QUICK START

大多数开发任务只需要调用 `scd-quickdev` 并说明目标：

```text
使用 scd-quickdev 修复登录后偶发白屏，并补回归验证。
使用 scd-quickdev 增加 CSV 导出，完成后提 PR 并合并 main。
使用 scd-ui-polish 优化现有页面，实际检查桌面和手机并展示前后对比。
使用 scd-understand 讲解消息虚拟化如何实现，并批判当前架构。
使用 scd-test 核对这个 PR 是否满足原始需求和批准后的验收条件。
```

QuickDev 先核对具体技术方案和精确 Git 计划，并取得开工授权。涉及关键行为时，
在计划阶段使用 [scd-test](./skills/scd-test/SKILL.md) 按原始需求设计验证和反例。
批准场景由计划保存，中文 Issue 引用场景并承接实施和证据。实质变化需要重新确认，
获批范围内继续交付。命令、路径和机器状态标识保持原样。
十七个 Thinloop Skill 的说明、提示词、参考契约和模板也统一使用中文。

合并前由现有的独立验收 Agent 使用 scd-test 核对原始要求、获批场景和实际行为。
QuickDev 重新审计整张 Issue：验收项必须有直接行为证据，实施
任务必须标记为 `DONE`、`SUPERSEDED` 或 `N/A`，交付差异、检查和阻塞也必须闭合。
页面、路由、组件交互或可见样式发生变化时，不论是否走过 UIUX，都必须通过真实
浏览器控件完成关键旅程，并记录页面、状态、视口、视觉 ID 和截图或追踪证据；
浏览器路径不可用时只能 `BLOCKED`，不能用构建或 API 调用代替。
UIUX 设计与页面验收自动使用同一份[页面视觉质量标准](./skills/scd-uiux/references/visual-quality.md)，
覆盖八维检查、修改前基线、至少两轮自审及同条件前后对比。已有页面可单独调用
`scd-ui-polish`；清晰局部修复不扩大成整体设计。

### 十一条规范路由

下面的十一条路由由
[`config/routing-kernel.json`](./config/routing-kernel.json) 统一生成；修改路由时只改该事实源。

<!-- thinloop-routing-kernel:start source=config/routing-kernel.json -->
1. **Next**：只问状态、阻塞或下一步 → `scd-next`：只读实时 Issue、PR、Initiative DAG 与验收证据，给出唯一下一行动。
2. **Understand**：只读讲解子系统、特性或流程如何工作 → `scd-understand`：先判复杂度，简单问题单次探索直答，复杂问题拆 2–4 个互不重叠的并行探索角度再合成统一讲解；显式要求批判时按六棱镜量规派独立批评者并由主导四桶裁决；全程只读。
3. **QuickDev**：清晰的单交付仓库变更 → `scd-quickdev`：关键行为开工前用 scd-test 按原始需求设计测试，再确认具体方案、Git计划并获得开工授权；以一个中文 Issue 为边界实施，scd-test 独立验收通过后才合并，高风险动作仍需明确批准。
4. **Test**：设计验收测试或复核实现证据 → `scd-test`：对照原始要求和已批准版本，设计可观察场景或独立验收候选；代码交付仍由已获批的 QuickDev 处理。
5. **Research**：产品前期用户、需求强度、竞品或替代方案研究，或新产品缺乏关键机会证据 → `scd-research`：可独立交付研究，需要定义产品时交给 Discovery。
6. **Discovery**：产品结果仍不清楚，尤其是从 0 到 1 或多个相互依赖的产品决定 → `scd-discovery`。
7. **Project**：已批准的稳定结果包含多个可独立验证交付 → `scd-project`：只建立并校验 Initiative、Delivery Issues 与依赖 DAG，不执行实现。
8. **Execute**：已批准 Initiative 需要开始、继续、恢复或完成 → `scd-execute`：选择当前安全 READY 波次，每个 Issue 进入隔离 QuickDev 通道。
9. **Reengineering**：跨语言、框架、架构、存储或运行时替换，或项目级大幅重构 → `scd-reengineering`：先固定来源、兼容性与切换门，再消费批准的 DAG。
10. **条件设计**：只有真实复杂度需要时才加入设计：重要 Web 体验 → `scd-uiux`；已有页面视觉打磨 → `scd-ui-polish`；领域、系统或共享接口边界 → `scd-architecture`。
11. **显式治理**：只有用户明确要求时才调用治理与个人能力：`scd-maintenance`、`scd-knowledge`、`scd-agents-rules`、`scd-evolve`、`scd-interview`；普通开发不得自动触发。
<!-- thinloop-routing-kernel:end -->

新产品的 `.scd/product/prd.md` 保存产品级 why/what、MVP、`FR-*` 需求和成功
指标；Initiative 保存交付拓扑，各 Delivery Issue 保存自身切片和验收。PR
保存实现证据、工程审阅和回滚边界。清晰单功能和 Bug 仍直接使用 Issue，不会
制造 PRD，也不强制创建 worktree。

<a id="capabilities"></a>

## 完整十七 Skill 目录 / FULL CATALOG

<table width="100%">
  <tr>
    <td width="33%" valign="top">
      <img src="./assets/retro-discovery.png" alt="SCD Discovery 复古工程图标" width="92">
      <h3><a href="./skills/scd-discovery/SKILL.md">01 · SCD Discovery</a></h3>
      <p>把模糊想法收敛为批准的交付契约；从 0 到 1 时形成轻量 PRD。</p>
      <p><strong>适合：</strong>新产品、复杂功能、多个产品决定相互依赖。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-uiux.png" alt="SCD UIUX 复古工程图标" width="92">
      <h3><a href="./skills/scd-uiux/SKILL.md">02 · SCD UIUX</a></h3>
      <p>把稳定的产品行为设计成 UX 契约、项目内 UI 图和可练习原型。</p>
      <p><strong>适合：</strong>重要页面、复杂用户流、页面状态、响应式交互与视觉设计。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-architecture.png" alt="SCD Architecture 复古工程图标" width="92">
      <h3><a href="./skills/scd-architecture/SKILL.md">03 · SCD Architecture</a></h3>
      <p>把产品行为翻译为领域、系统边界和共享机器契约。</p>
      <p><strong>适合：</strong>新系统、公共接口和高影响技术边界。</p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <img src="./assets/retro-project.png" alt="SCD Project 复古项目依赖图标" width="92">
      <h3><a href="./skills/scd-project/SKILL.md">04 · SCD Project</a></h3>
      <p>把多交付项目拆成 Initiative、独立 Issue 和可验证依赖图。</p>
      <p><strong>适合：</strong>多个交付切片、跨 Issue 前置依赖和集成闸门。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-project.png" alt="SCD Execute 复古项目执行图标" width="92">
      <h3><a href="./skills/scd-execute/SKILL.md">05 · SCD Execute</a></h3>
      <p>消费已批准的 Initiative DAG，按安全 READY 波次并行交付。</p>
      <p><strong>适合：</strong>开始、继续或恢复普通多交付项目。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-dev-loop.png" alt="SCD QuickDev 复古工程图标" width="92">
      <h3><a href="./skills/scd-quickdev/SKILL.md">06 · SCD QuickDev</a></h3>
      <p>从 Issue 开始完成诊断、开发、验证、PR 和可自动合并的交付。</p>
      <p><strong>适合：</strong>Bug、清晰功能、已批准 Issue 和跨会话实现。</p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <img src="./assets/retro-knowledge.png" alt="SCD Knowledge 复古工程图标" width="92">
      <h3><a href="./skills/scd-knowledge/SKILL.md">07 · SCD Knowledge</a></h3>
      <p>把已证实的开发经验沉淀为短知识，并在需要时找回。</p>
      <p><strong>适合：</strong>主动沉淀、查找或维护开发经验。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-maintenance.png" alt="SCD Maintenance 复古工程图标" width="92">
      <h3><a href="./skills/scd-maintenance/SKILL.md">08 · SCD Maintenance</a></h3>
      <p>主动审计并小批修复技术债和代码—文档漂移。</p>
      <p><strong>适合：</strong>主动扫描、清理、对齐或维护现有仓库。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-evolve.png" alt="SCD Evolve 复古工程图标" width="92">
      <h3><a href="./skills/scd-evolve/SKILL.md">09 · SCD Evolve</a></h3>
      <p>从一次开发互动中诊断 Skill 问题，经用户批准后做可回滚试验。</p>
      <p><strong>适合：</strong>主动复盘并优化本次真正使用过的 Thinloop Skill。</p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <img src="./assets/retro-reengineering.svg" alt="SCD Reengineering 复古工程图标" width="92">
      <h3><a href="./skills/scd-reengineering/SKILL.md">10 · SCD Reengineering</a></h3>
      <p>用行为基线和兼容边界治理项目级重构、跨语言或跨架构重新实现。</p>
      <p><strong>适合：</strong>开源项目重写、技术栈迁移、渐进替换和大型重构。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-project.png" alt="SCD Next 复古项目导航图标" width="92">
      <h3><a href="./skills/scd-next/SKILL.md">11 · SCD Next</a></h3>
      <p>只读扫描实时 Issue、PR、Initiative DAG 和验收状态，给出唯一下一步。</p>
      <p><strong>适合：</strong>查看当前进度、未完成工作、阻塞原因或恢复入口。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-interview.svg" alt="SCD Interview 复古工程图标" width="92">
      <h3><a href="./skills/scd-interview/SKILL.md">12 · SCD Interview</a></h3>
      <p>回顾对话，提炼带参考答案的面试题，确认后存到个人题库。</p>
      <p><strong>适合：</strong>备考复习、面试准备、把开发讨论沉淀成题目。</p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <img src="./assets/retro-uiux.png" alt="SCD UI Polish 页面视觉优化图标" width="92">
      <h3><a href="./skills/scd-ui-polish/SKILL.md">13 · SCD UI Polish</a></h3>
      <p>检查已有页面，复用八维视觉标准打磨，并展示真实页面前后对比。</p>
      <p><strong>适合：</strong>已有网页的视觉优化、响应式与交互细节打磨。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-discovery.png" alt="SCD Research 产品研究图标" width="92">
      <h3><a href="./skills/scd-research/SKILL.md">14 · SCD Research</a></h3>
      <p>研究用户、竞品与替代，核对需求证据和关键假设，决定是否继续投入。</p>
      <p><strong>适合：</strong>产品前期调研、用户研究、竞品分析和机会验证。</p>
    </td>
    <td width="33%" valign="top">
      <img src="./assets/retro-dev-loop.png" alt="SCD Test 验收图标" width="92">
      <h3><a href="./skills/scd-test/SKILL.md">15 · SCD Test</a></h3>
      <p>从原始要求设计可观察的测试，或核对候选实现与真实验收证据。</p>
      <p><strong>适合：</strong>关键回归场景、被弱化的测试断言和已有交付的独立验收。</p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <img src="./assets/retro-interview.svg" alt="SCD Agents Rules 复古工程图标" width="92">
      <h3><a href="./skills/scd-agents-rules/SKILL.md">16 · SCD Agents Rules</a></h3>
      <p>回顾对话，提炼跨任务成立的仓库规则，确认后写入 AGENTS.md 标记块并暂存。</p>
      <p><strong>适合：</strong>把反复出现的纠正与偏好整理成每个 Agent 都会读到的全局规则。</p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <img src="./assets/retro-understand.svg" alt="SCD Understand 复古工程图标" width="92">
      <h3><a href="./skills/scd-understand/SKILL.md">17 · SCD Understand</a></h3>
      <p>只读讲解子系统如何工作：并行探索后合成五段讲解，可选六棱镜架构批判与四桶裁决。</p>
      <p><strong>适合：</strong>接手陌生子系统、读旧代码、onboarding 级理解与架构评审。</p>
    </td>
  </tr>
</table>

> 能力卡直达各 Skill 的权威说明；更细的契约和模板沿其 `Resources` 按需读取，不在 README 重复维护。

<a id="workflow"></a>

## 工作闭环 / WORKFLOW

<p align="center">
  <img src="./assets/flows/thinloop-overview.svg" alt="Thinloop 总体闭环：新产品经需求澄清形成批准 PRD，再按需完成体验、架构和项目拆解，由 Execute 组织 READY 波次并通过 QuickDev 独立交付" width="100%">
</p>

清晰任务直接开发；不清晰的需求先讨论；多交付项目才增加 Project 拆解。
Execute 消费普通已批准 Initiative 的 READY 波次；Reengineering 在此基础上
增加源码、兼容性和集成门禁。清晰单交付不制造本地 Spec；新产品只保留一个
批准的轻量 PRD。Next 在用户不知道如何继续时只读重建当前进度并把工作交给
正确的责任 Skill。默认不强制 TDD、角色系统或固定阶段；Project 自身不执行
工程 loop，QuickDev 每个 lane 只固定使用一个独立验收 Agent，并在验收前闭合
Issue 的验收、实施和交付三本账；页面差异还必须通过真实浏览器门。完整的
路由、状态与契约说明见[工作流与项目状态](./docs/workflow-and-state.md)。

<a id="skill-flows"></a>

## 十七个技能如何工作 / SKILL FLOWS

<p><img src="./assets/flows/scd-discovery.svg" alt="SCD Discovery 流程：从用户问题和 MVP 边界到批准后的轻量 PRD 或 Delivery Issue" width="100%"></p>
<p><img src="./assets/flows/scd-uiux.svg" alt="SCD UIUX 流程：从稳定产品核心到 UX 契约、项目内视觉交付、必要原型与确认后的实施就绪设计" width="100%"></p>
<p><img src="./assets/flows/scd-architecture.svg" alt="SCD Architecture 流程：从仓库事实到领域边界和机器可读契约" width="100%"></p>
<p><img src="./assets/flows/scd-project.svg" alt="SCD Project 流程：从批准的 PRD 或产品契约到 Initiative、Delivery Issues 和就绪依赖图" width="100%"></p>
<p><img src="./assets/flows/scd-execute.svg" alt="SCD Execute 流程：从批准的 Initiative DAG 到安全 READY 波次、隔离 QuickDev lanes 和集成验收" width="100%"></p>
<p><img src="./assets/flows/scd-quickdev.svg" alt="SCD QuickDev 流程：中文 Issue 默认继续，经诊断实现、整张 Issue 完成审计、页面浏览器验收和独立验收后，合并复核 main 并关闭 Issue" width="100%"></p>
<p><img src="./assets/flows/scd-knowledge.svg" alt="SCD Knowledge 流程：从显式请求和证据到确认后的知识写入或检索" width="100%"></p>
<p><img src="./assets/flows/scd-maintenance.svg" alt="SCD Maintenance 流程：从仓库信号到证据确认和有边界的修复" width="100%"></p>
<p><img src="./assets/flows/scd-evolve.svg" alt="SCD Evolve 流程：从可见证据和归因到人工批准的可回滚试验" width="100%"></p>
<p><img src="./assets/flows/scd-reengineering.svg" alt="SCD Reengineering 流程：从固定上游和行为基线到可验证的重构或重新实现" width="100%"></p>
<p><img src="./assets/flows/scd-next.svg" alt="SCD Next 流程：从实时 Issue、PR、Initiative DAG 和验收证据到唯一建议下一步" width="100%"></p>
<p><img src="./assets/flows/scd-understand.svg" alt="SCD Understand 流程：从用户问题和复杂度判定经并行探索与合成讲解到可选六棱镜批判和四桶裁决" width="100%"></p>
<p><img src="./assets/flows/scd-ui-polish.svg" alt="SCD UI Polish 流程：从真实页面基线到统一视觉方向、QuickDev 实施、八维复查和前后对比" width="100%"></p>
<p><img src="./assets/flows/scd-interview.svg" alt="SCD Interview 流程：从显式请求和对话回顾到确认后的面试题写入或检索" width="100%"></p>
<p><img src="./assets/flows/scd-agents-rules.svg" alt="SCD Agents Rules 流程：从显式请求和对话证据经全局准入门与确认后写入 AGENTS.md 标记块并暂存" width="100%"></p>

<p><img src="./assets/flows/scd-research.svg" alt="SCD Research 流程：从用户任务、竞品替代和证据反证到假设验证、独立研究结果或 Discovery 交接" width="100%"></p>

Research 可以独立回答产品是否值得继续；需要定义产品时，Research → Discovery。
已有充分研究或批准规格直接复用，清晰局部变更不强制市场调研。研究计划、需求契约
和真实付费/留存验证是不同证据，不能互相替代。

<p><img src="./assets/flows/scd-test.svg" alt="SCD Test 流程：从原始要求到批准行为、测试场景与独立验收证据" width="100%"></p>

每张图只保留该 Skill 的五个关键节点；完整触发条件、分支和安全边界仍以对应
`SKILL.md` 为准。

<a id="docs"></a>

## 文档索引 / DOCS

| 文档 | 内容 |
|---|---|
| [工作流与项目状态](./docs/workflow-and-state.md) | 路由原则、Issue/PR 边界、最小状态与契约入口 |
| [安装与更新指南](./docs/installation.md) | 十类 Agent（含 DeepSeek Harness、Pi、CodeWhale 与 Reasonix）的安装、升级、调用与 Evolve 源码配置 |
| [验证指南](./docs/verification.md) | 仓库校验命令、各 Agent 的运行时证据与已知边界 |
| [评测说明](./EVALUATION.md) | 评测方法、历史证据与限制 |

> 技能、路由或计数变更时，同步更新本 README 与上表文档的全部相关计数表面（含 `config/platform-capabilities.json` 文案与路由生成块），不能只改测试断言；Agent 侧硬约束见根目录 `AGENTS.md` 规则块。

---

<p align="center">
  <strong>DEEPER UNDERSTANDING · LESS CEREMONY · STRONGER EVIDENCE</strong>
  <br>
  MIT License · 2026 mindcarver
</p>

方案与开工前提：按[计划确认契约](skills/scd-quickdev/references/planning-contract.md)先确认具体技术选择、精确Git计划版本和开工范围，再连续完成普通交付；新选择或实质变更重新确认。纯状态查询不创建开发计划。
