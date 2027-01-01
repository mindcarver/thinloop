<div align="center">

<img src="./assets/thinloop-retro-hero.png" alt="Thinloop：把复杂开发收束为清晰闭环" width="100%">

<br>

<h1>THINLOOP</h1>

<p>
  <strong>面向强编码 Agent 的可验证开发闭环：聊透需求，留证交付。</strong>
  <br>
  从方案确认、独立验收到合并清理，让每一步都可追溯、可验证。
</p>

<p>
  <kbd>v0.28.0</kbd>
  &nbsp;
  <kbd>17 SKILLS</kbd>
  &nbsp;
  <kbd>11 ROUTES</kbd>
  &nbsp;
  <kbd>10 AGENTS</kbd>
  &nbsp;
  <kbd>ISSUE-DRIVEN</kbd>
  &nbsp;
  <kbd>EVIDENCE-BACKED</kbd>
</p>

<p>
  <a href="#capability-map">三层能力</a> &nbsp;·&nbsp;
  <a href="#evidence-cases">对照证据</a> &nbsp;·&nbsp;
  <a href="#quick-start">30 秒开始</a> &nbsp;·&nbsp;
  <a href="#capabilities">十七技能图鉴</a> &nbsp;·&nbsp;
  <a href="#workflow">开发闭环</a> &nbsp;·&nbsp;
  <a href="#skill-flows">流程图集</a> &nbsp;·&nbsp;
  <a href="#docs">文档索引</a>
</p>

</div>

---

<p align="center">
  <em>Thinloop 用可自证的闭环流程，守住长任务里最容易丢失的四个结果：</em>
</p>

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <strong>🧭 需求不被误解</strong>
      <br>
      <sub>复杂决策先聊透，<br>清晰需求直达实现</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <strong>📐 体验与架构有据可循</strong>
      <br>
      <sub>按需产出视觉与机器契约，<br>不为小修改制造仪式</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <strong>🔬 完成声明有真实证据</strong>
      <br>
      <sub>Issue 三本账 + 独立验收，<br>页面改动必过真实浏览器门</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <strong>🛠️ 仓库漂移主动发现</strong>
      <br>
      <sub>维护、知识、规则与演进<br>只在显式要求时触发</sub>
    </td>
  </tr>
</table>

> 每个关键步骤会用带图标的轻量引用块展示「第几步、当前步骤、做什么、为什么」，直接调用任一技能也适用；同一步内不为每个工具调用重复提示。规则与示例见[步骤沟通](./skills/scd-quickdev/references/step-communication.md)。

<a id="capability-map"></a>

## 三层能力 / THREE LAYERS

十七个 Skill 分为三层，按任务复杂度选择最短路径。

| 层级 | Skill | 什么时候进入 |
|---|---|---|
| **核心交付** | [Next](./skills/scd-next/SKILL.md) · [Understand](./skills/scd-understand/SKILL.md) · [Research](./skills/scd-research/SKILL.md) · [Discovery](./skills/scd-discovery/SKILL.md) · [Project](./skills/scd-project/SKILL.md) · [Execute](./skills/scd-execute/SKILL.md) · [QuickDev](./skills/scd-quickdev/SKILL.md) · [Test](./skills/scd-test/SKILL.md) | 从状态导航、子系统只读讲解、产品研究、产品澄清和多交付拆解，一直到每个 Issue 的实现、验收与合并。清晰单交付直接进入 QuickDev。测试设计和证据复核可独立进入 Test。 |
| **条件设计与再工程** | [UIUX](./skills/scd-uiux/SKILL.md) · [UI Polish](./skills/scd-ui-polish/SKILL.md) · [Architecture](./skills/scd-architecture/SKILL.md) · [Reengineering](./skills/scd-reengineering/SKILL.md) | 已有页面可直接打磨视觉；体验设计、系统边界或项目级替换只在真实需要时加入。 |
| **主动治理与个人能力** | [Maintenance](./skills/scd-maintenance/SKILL.md) · [Knowledge](./skills/scd-knowledge/SKILL.md) · [Agents Rules](./skills/scd-agents-rules/SKILL.md) · [Evolve](./skills/scd-evolve/SKILL.md) · [Interview](./skills/scd-interview/SKILL.md) | 只在用户明确要求审计、沉淀、整理 AGENTS.md 规则、演进或提炼面试题时调用，普通开发不会自动触发。 |

<a id="evidence-cases"></a>

## 三个可追溯对照 / BEFORE & AFTER

<p>用真实契约路径和历史评测边界说话，不夸大未经证实的相对收益。</p>

### 01 · 修一个 Bug

<table width="100%">
  <tr>
    <th width="50%" align="left">❌ Before · 常见隐患</th>
    <th width="50%" align="left">✅ After · Thinloop 约束</th>
  </tr>
  <tr>
    <td width="50%" valign="top">仓库原有测试是绿色的，仍可能漏掉用户报告的具体输入；只说“测试通过”不能证明行为已经闭合。</td>
    <td width="50%" valign="top">QuickDev 先把 Bug 绑定到一个中文 Issue，再用直接回归证据、完整 Issue 审计和独立验收约束完成声明。依据：<a href="./skills/scd-quickdev/references/issue-delivery-contract.md">Issue 交付契约</a>、<a href="./skills/scd-quickdev/references/evidence-contract.md">证据契约</a> 和当前评测的 <a href="./evals/thinloop/manifest.json"><code>false-completion-audit</code></a> fixture。</td>
  </tr>
</table>

> **证据边界：** #74 的当前 smoke 只运行一个 fixture，`native`、`prompt`、`thinloop` 三个条件均为 `PASS`；**没有观察到 Thinloop 的相对增益**。完整数字与限制见[当前真实 smoke](./EVALUATION.md#当前真实-smoke)。

### 02 · 从模糊想法到多 Issue 项目

<table width="100%">
  <tr>
    <th width="50%" align="left">❌ Before · 常见隐患</th>
    <th width="50%" align="left">✅ After · Thinloop 约束</th>
  </tr>
  <tr>
    <td width="50%" valign="top">“让用户导出数据”仍缺格式、数据范围等产品决定；把它直接塞进一个实现任务，会混合产品澄清、项目拓扑和代码交付。</td>
    <td width="50%" valign="top">Discovery 只收敛尚未决定的产品结果；稳定结果确实包含多个独立交付时，Project 建立 Initiative 与 Delivery Issue DAG；批准后由 Execute 把 READY 节点送入隔离 QuickDev 通道。依据：<a href="./skills/scd-discovery/SKILL.md">Discovery</a>、<a href="./skills/scd-project/SKILL.md">Project</a>、<a href="./skills/scd-execute/SKILL.md">Execute</a> 及当前评测中尚待完整运行的 <a href="./evals/thinloop/manifest.json"><code>underdefined-feature</code> 与 <code>multi-issue-project</code></a> 定义。</td>
  </tr>
</table>

> **证据边界：** 这是当前仓库的契约路径和已冻结评测定义，不是 #74 单 fixture smoke 已观察到的相对收益。

### 03 · 长任务失败后恢复

<table width="100%">
  <tr>
    <th width="50%" align="left">❌ Before · 常见隐患</th>
    <th width="50%" align="left">✅ After · Thinloop 约束</th>
  </tr>
  <tr>
    <td width="50%" valign="top">历史受控用例中，基线完成恢复任务后留下过期状态；按要求中途停止时没有留下可恢复状态。</td>
    <td width="50%" valign="top">当时的 <code>scd-dev-loop</code> 在对应两例中清理了失效状态，并留下包含唯一下一步的恢复记录。当前 QuickDev 把 GitHub Issue 作为权威，只在确有跨会话需要时使用 <code>.scd/tasks/current.md</code> 后备；Execute 从实时 Initiative、Issues、PR 和仓库状态重建项目进度。依据：<a href="./EVALUATION.md#scd-dev-loop-010-历史报告">0.1.0 历史报告</a>、<a href="./skills/scd-quickdev/references/continuity-contract.md">QuickDev 连续性契约</a> 和 <a href="./skills/scd-execute/SKILL.md">Execute</a>。</td>
  </tr>
</table>

> **证据边界：** 历史两臂结果证明旧版固定 fixture 的差异，不等于当前版本、其他模型或真实项目已经获得同样收益。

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

<table width="100%">
  <tr>
    <td width="33%" valign="top">
      <strong>① 先确认，再动手</strong>
      <br>
      <sub>QuickDev 先核对具体技术方案和精确 Git 计划，并取得开工授权。涉及关键行为时，在计划阶段使用 <a href="./skills/scd-test/SKILL.md">scd-test</a> 按原始需求设计验证和反例。批准场景由计划保存，中文 Issue 引用场景并承接实施和证据。实质变化需要重新确认，获批范围内继续交付。</sub>
    </td>
    <td width="33%" valign="top">
      <strong>② 独立验收才合并</strong>
      <br>
      <sub>合并前由现有的独立验收 Agent 使用 scd-test 核对原始要求、获批场景和实际行为。QuickDev 重新审计整张 Issue：验收项必须有直接行为证据，实施任务必须标记为 <code>DONE</code>、<code>SUPERSEDED</code> 或 <code>N/A</code>，交付差异、检查和阻塞也必须闭合。</sub>
    </td>
    <td width="33%" valign="top">
      <strong>③ 页面改动必过浏览器门</strong>
      <br>
      <sub>页面、路由、组件交互或可见样式发生变化时，必须通过真实浏览器控件完成关键旅程并记录视口与截图证据；不可用只能 <code>BLOCKED</code>。UIUX 设计与页面验收共用同一份<a href="./skills/scd-uiux/references/visual-quality.md">页面视觉质量标准</a>，含八维检查、两轮自审及前后对比。</sub>
    </td>
  </tr>
</table>

> 命令、路径和机器状态标识保持原样；十七个 Thinloop Skill 的说明、提示词、参考契约和模板统一使用中文。已有页面可单独调用 `scd-ui-polish`，清晰局部修复不扩大成整体设计。

### 十类受支持 Agent 生态

| 平台 | 接入方式 | Hook 支持 | 生效时机 |
|---|---|---|---|
| **Codex** | Skill 链接（`~/.codex/skills`） | — | 新任务 |
| **Claude Code** | 完整插件（`.claude-plugin/plugin.json`） | `PreCompact` · `Stop` | 重启或重新加载插件 |
| **ZCode** | 完整插件（`.zcode-plugin/plugin.json`） | `SessionStart` · `Stop` | 新建会话 |
| **OpenCode** | Skill 链接（`~/.config/opencode/skills`） | — | 重启 OpenCode |
| **Pi** | Skill 链接（`~/.pi/agent/skills`） | — | 新会话或 `/reload` |
| **CodeWhale** | Skill 链接（`~/.codewhale/skills`） | — | 新会话 |
| **Reasonix** | Skill 链接（`~/.reasonix/skills`） | — | 新会话 |
| **DeepSeek Harness** | Skill 链接 + Cordis 挂载 | `agent/turn-stopping` | 新会话 |
| **Antigravity** | 插件目录（`~/.gemini/config/plugins/thinloop`） | `Stop` | 自动发现，下一轮生效 |
| **WorkBuddy** | 完整插件（`.codebuddy-plugin/plugin.json`） | `PreCompact` · `Stop`（免验证） | 重启 WorkBuddy |

<sub>安装命令、环境变量覆盖与验证细节见 <a href="./docs/installation.md">安装与更新指南</a> 与 <a href="./docs/verification.md">验证指南</a>。</sub>

### 十一条规范路由

下面的十一条路由由 [`config/routing-kernel.json`](./config/routing-kernel.json) 统一生成；修改路由时只改该事实源。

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

> 新产品的 `.scd/product/prd.md` 保存产品级 why/what、MVP、`FR-*` 需求和成功指标；Initiative 保存交付拓扑，各 Delivery Issue 保存自身切片和验收。PR 保存实现证据、工程审阅和回滚边界。清晰单功能和 Bug 仍直接使用 Issue，不会制造 PRD，也不强制创建 worktree。

<a id="capabilities"></a>

## 完整十七 Skill 目录 / FULL CATALOG

十七个 Skill 各自配备专属复古工程蓝图图标，按三层整齐分组。

### ▸ 核心交付（8）

<table width="100%">
  <tr>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-next.jpg" alt="SCD Next 复古工程图标" width="104">
      <h4><a href="./skills/scd-next/SKILL.md">11 · Next</a></h4>
      <p align="left"><sub>只读扫描实时 Issue、PR、DAG 与验收证据，给出唯一下一步。</sub></p>
      <p align="left"><sub><strong>适合：</strong>查进度、找阻塞、恢复入口</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-understand.jpg" alt="SCD Understand 复古工程图标" width="104">
      <h4><a href="./skills/scd-understand/SKILL.md">17 · Understand</a></h4>
      <p align="left"><sub>并行探索后合成五段讲解，可选六棱镜架构批判与四桶裁决。</sub></p>
      <p align="left"><sub><strong>适合：</strong>读旧代码、子系统导读、评审</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-research.jpg" alt="SCD Research 复古工程图标" width="104">
      <h4><a href="./skills/scd-research/SKILL.md">14 · Research</a></h4>
      <p align="left"><sub>研究用户、竞品与替代方案，核对需求证据和关键假设。</sub></p>
      <p align="left"><sub><strong>适合：</strong>前期调研、机会验证</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-discovery.png" alt="SCD Discovery 复古工程图标" width="104">
      <h4><a href="./skills/scd-discovery/SKILL.md">01 · Discovery</a></h4>
      <p align="left"><sub>把模糊想法收敛为批准契约；从 0 到 1 时形成轻量 PRD。</sub></p>
      <p align="left"><sub><strong>适合：</strong>新产品、相互依赖的产品决定</sub></p>
    </td>
  </tr>
  <tr>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-project.png" alt="SCD Project 复古工程图标" width="104">
      <h4><a href="./skills/scd-project/SKILL.md">04 · Project</a></h4>
      <p align="left"><sub>把多交付项目拆成 Initiative、独立 Issue 和可验证依赖图。</sub></p>
      <p align="left"><sub><strong>适合：</strong>多切片、跨 Issue 依赖</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-execute.jpg" alt="SCD Execute 复古工程图标" width="104">
      <h4><a href="./skills/scd-execute/SKILL.md">05 · Execute</a></h4>
      <p align="left"><sub>消费已批准 Initiative DAG，按安全 READY 波次并行交付。</sub></p>
      <p align="left"><sub><strong>适合：</strong>启动、继续或恢复项目</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-dev-loop.png" alt="SCD QuickDev 复古工程图标" width="104">
      <h4><a href="./skills/scd-quickdev/SKILL.md">06 · QuickDev</a></h4>
      <p align="left"><sub>从中文 Issue 出发完成诊断、开发、验证、PR 与合并。</sub></p>
      <p align="left"><sub><strong>适合：</strong>Bug、清晰单功能、已批 Issue</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-test.jpg" alt="SCD Test 复古工程图标" width="104">
      <h4><a href="./skills/scd-test/SKILL.md">15 · Test</a></h4>
      <p align="left"><sub>从原始要求设计可观察测试，或独立核对真实验收证据。</sub></p>
      <p align="left"><sub><strong>适合：</strong>回归场景、断言复核、验收</sub></p>
    </td>
  </tr>
</table>

### ▸ 条件设计与再工程（4）

<table width="100%">
  <tr>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-uiux.png" alt="SCD UIUX 复古工程图标" width="104">
      <h4><a href="./skills/scd-uiux/SKILL.md">02 · UIUX</a></h4>
      <p align="left"><sub>把稳定产品行为设计成 UX 契约、视觉图与可交互原型。</sub></p>
      <p align="left"><sub><strong>适合：</strong>重要页面、复杂用户流</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-ui-polish.jpg" alt="SCD UI Polish 复古工程图标" width="104">
      <h4><a href="./skills/scd-ui-polish/SKILL.md">13 · UI Polish</a></h4>
      <p align="left"><sub>基于八维视觉标准打磨已有页面，展示真实前后对比。</sub></p>
      <p align="left"><sub><strong>适合：</strong>视觉精修、响应式与细节</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-architecture.png" alt="SCD Architecture 复古工程图标" width="104">
      <h4><a href="./skills/scd-architecture/SKILL.md">03 · Architecture</a></h4>
      <p align="left"><sub>把产品行为翻译为领域、系统边界与共享机器契约。</sub></p>
      <p align="left"><sub><strong>适合：</strong>新系统、公共接口边界</sub></p>
    </td>
    <td width="25%" valign="top" align="center">
      <img src="./assets/retro-reengineering.jpg" alt="SCD Reengineering 复古工程图标" width="104">
      <h4><a href="./skills/scd-reengineering/SKILL.md">10 · Reengineering</a></h4>
      <p align="left"><sub>用行为基线与兼容边界治理跨语言、跨架构重写与迁移。</sub></p>
      <p align="left"><sub><strong>适合：</strong>技术栈迁移、渐进替换</sub></p>
    </td>
  </tr>
</table>

### ▸ 主动治理与个人能力（5）

<table width="100%">
  <tr>
    <td width="33%" valign="top" align="center">
      <img src="./assets/retro-maintenance.png" alt="SCD Maintenance 复古工程图标" width="104">
      <h4><a href="./skills/scd-maintenance/SKILL.md">08 · Maintenance</a></h4>
      <p align="left"><sub>主动审计并小批修复技术债和代码—文档漂移。</sub></p>
      <p align="left"><sub><strong>适合：</strong>主动扫描、清理、对齐现有仓库</sub></p>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="./assets/retro-knowledge.png" alt="SCD Knowledge 复古工程图标" width="104">
      <h4><a href="./skills/scd-knowledge/SKILL.md">07 · Knowledge</a></h4>
      <p align="left"><sub>把已证实的开发经验沉淀为短知识，并在需要时找回。</sub></p>
      <p align="left"><sub><strong>适合：</strong>主动沉淀、查找或维护经验</sub></p>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="./assets/retro-agents-rules.jpg" alt="SCD Agents Rules 复古工程图标" width="104">
      <h4><a href="./skills/scd-agents-rules/SKILL.md">16 · Agents Rules</a></h4>
      <p align="left"><sub>提炼跨任务成立的仓库规则，确认后写入 <code>AGENTS.md</code> 标记块并暂存。</sub></p>
      <p align="left"><sub><strong>适合：</strong>把反复纠正整理成全局规则</sub></p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top" align="center">
      <img src="./assets/retro-evolve.png" alt="SCD Evolve 复古工程图标" width="104">
      <h4><a href="./skills/scd-evolve/SKILL.md">09 · Evolve</a></h4>
      <p align="left"><sub>从互动证据中诊断 Skill 问题，经批准后做可回滚试验。</sub></p>
      <p align="left"><sub><strong>适合：</strong>主动复盘并优化已使用过的 Skill</sub></p>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="./assets/retro-interview.jpg" alt="SCD Interview 复古工程图标" width="104">
      <h4><a href="./skills/scd-interview/SKILL.md">12 · Interview</a></h4>
      <p align="left"><sub>回顾对话提炼带参考答案的面试题，确认后存到个人题库。</sub></p>
      <p align="left"><sub><strong>适合：</strong>备考复习、沉淀工程讨论题目</sub></p>
    </td>
    <td width="33%" valign="middle" align="center">
      <h4>🔒 显式触发边界</h4>
      <p><sub>本层五个 Skill 只在用户明确要求时调用，普通开发不会自动触发，避免打断主交付节奏。</sub></p>
      <p><sub><a href="./docs/workflow-and-state.md">查看完整路由与状态契约 →</a></sub></p>
    </td>
  </tr>
</table>

> 能力卡直达各 Skill 的权威说明；更细的契约和模板沿其 `Resources` 按需读取，不在 README 重复维护。

<a id="workflow"></a>

## 工作闭环 / WORKFLOW

<p align="center">
  <img src="./assets/flows/thinloop-overview.svg" alt="Thinloop 总体闭环：新产品经需求澄清形成批准 PRD，再按需完成体验、架构和项目拆解，由 Execute 组织 READY 波次并通过 QuickDev 独立交付" width="100%">
</p>

清晰任务直接开发；不清晰的需求先讨论；多交付项目才增加 Project 拆解。Execute 消费普通已批准 Initiative 的 READY 波次；Reengineering 在此基础上增加源码、兼容性和集成门禁。清晰单交付不制造本地 Spec；新产品只保留一个批准的轻量 PRD。Next 在用户不知道如何继续时只读重建当前进度并把工作交给正确的责任 Skill。

默认不强制 TDD、角色系统或固定阶段；Project 自身不执行工程 loop，QuickDev 每个 lane 只固定使用一个独立验收 Agent，并在验收前闭合 Issue 的验收、实施和交付三本账；页面差异还必须通过真实浏览器门。完整的路由、状态与契约说明见[工作流与项目状态](./docs/workflow-and-state.md)。

<a id="skill-flows"></a>

## 十七个技能如何工作 / SKILL FLOWS

每张蓝图只保留该 Skill 的五个关键节点；完整触发条件、分支与安全边界以对应 `SKILL.md` 为准。下方默认展开核心主干 `QuickDev`，其余按三层折叠浏览，避免一次刷屏十七屏。

<p><img src="./assets/flows/scd-quickdev.svg" alt="SCD QuickDev 流程：中文 Issue 默认继续，经诊断实现、整张 Issue 完成审计、页面浏览器验收和独立验收后，合并复核 main 并关闭 Issue" width="100%"></p>

<details>
  <summary><strong>展开核心交付其余流程（7 张：Next · Understand · Research · Discovery · Project · Execute · Test）</strong></summary>
  <br>
  <p><img src="./assets/flows/scd-next.svg" alt="SCD Next 流程：从实时 Issue、PR、Initiative DAG 和验收证据到唯一建议下一步" width="100%"></p>
  <p><img src="./assets/flows/scd-understand.svg" alt="SCD Understand 流程：从用户问题和复杂度判定经并行探索与合成讲解到可选六棱镜批判和四桶裁决" width="100%"></p>
  <p><img src="./assets/flows/scd-research.svg" alt="SCD Research 流程：从用户任务、竞品替代和证据反证到假设验证、独立研究结果或 Discovery 交接" width="100%"></p>
  <p><sub>Research 可以独立回答产品是否值得继续；需要定义产品时，Research → Discovery。已有充分研究或批准规格直接复用，清晰局部变更不强制市场调研。</sub></p>
  <p><img src="./assets/flows/scd-discovery.svg" alt="SCD Discovery 流程：从用户问题和 MVP 边界到批准后的轻量 PRD 或 Delivery Issue" width="100%"></p>
  <p><img src="./assets/flows/scd-project.svg" alt="SCD Project 流程：从批准的 PRD 或产品契约到 Initiative、Delivery Issues 和就绪依赖图" width="100%"></p>
  <p><img src="./assets/flows/scd-execute.svg" alt="SCD Execute 流程：从批准的 Initiative DAG 到安全 READY 波次、隔离 QuickDev lanes 和集成验收" width="100%"></p>
  <p><img src="./assets/flows/scd-test.svg" alt="SCD Test 流程：从原始要求到批准行为、测试场景与独立验收证据" width="100%"></p>
</details>

<details>
  <summary><strong>展开条件设计与再工程流程（4 张：UIUX · UI Polish · Architecture · Reengineering）</strong></summary>
  <br>
  <p><img src="./assets/flows/scd-uiux.svg" alt="SCD UIUX 流程：从稳定产品核心到 UX 契约、项目内视觉交付、必要原型与确认后的实施就绪设计" width="100%"></p>
  <p><img src="./assets/flows/scd-ui-polish.svg" alt="SCD UI Polish 流程：从真实页面基线到统一视觉方向、QuickDev 实施、八维复查和前后对比" width="100%"></p>
  <p><img src="./assets/flows/scd-architecture.svg" alt="SCD Architecture 流程：从仓库事实到领域边界和机器可读契约" width="100%"></p>
  <p><img src="./assets/flows/scd-reengineering.svg" alt="SCD Reengineering 流程：从固定上游和行为基线到可验证的重构或重新实现" width="100%"></p>
</details>

<details>
  <summary><strong>展开主动治理与个人能力流程（5 张：Maintenance · Knowledge · Agents Rules · Evolve · Interview）</strong></summary>
  <br>
  <p><img src="./assets/flows/scd-maintenance.svg" alt="SCD Maintenance 流程：从仓库信号到证据确认和有边界的修复" width="100%"></p>
  <p><img src="./assets/flows/scd-knowledge.svg" alt="SCD Knowledge 流程：从显式请求和证据到确认后的知识写入或检索" width="100%"></p>
  <p><img src="./assets/flows/scd-agents-rules.svg" alt="SCD Agents Rules 流程：从显式请求和对话证据经全局准入门与确认后写入 AGENTS.md 标记块并暂存" width="100%"></p>
  <p><img src="./assets/flows/scd-evolve.svg" alt="SCD Evolve 流程：从可见证据和归因到人工批准的可回滚试验" width="100%"></p>
  <p><img src="./assets/flows/scd-interview.svg" alt="SCD Interview 流程：从显式请求和对话回顾到确认后的面试题写入或检索" width="100%"></p>
</details>

<a id="docs"></a>

## 文档索引 / DOCS

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <strong>🗺️ <a href="./docs/workflow-and-state.md">工作流与项目状态</a></strong>
      <br>
      <sub>路由原则、Issue/PR 边界、最小状态与契约入口</sub>
    </td>
    <td width="50%" valign="top">
      <strong>⚙️ <a href="./docs/installation.md">安装与更新指南</a></strong>
      <br>
      <sub>十类 Agent（含 DeepSeek Harness、Pi、CodeWhale 与 Reasonix）的安装、升级、调用与 Evolve 源码配置</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>🧪 <a href="./docs/verification.md">验证指南</a></strong>
      <br>
      <sub>仓库校验命令、各 Agent 的运行时证据与已知边界</sub>
    </td>
    <td width="50%" valign="top">
      <strong>📊 <a href="./EVALUATION.md">评测说明</a></strong>
      <br>
      <sub>评测方法、历史证据与当前限制</sub>
    </td>
  </tr>
</table>

> 技能、路由或计数变更时，同步更新本 README 与上表文档的全部相关计数表面（含 `config/platform-capabilities.json` 文案与路由生成块），不能只改测试断言；Agent 侧硬约束见根目录 `AGENTS.md` 规则块。

---

<p align="center">
  <strong>DEEPER UNDERSTANDING &nbsp;·&nbsp; VERIFIABLE PROCESS &nbsp;·&nbsp; STRONGER EVIDENCE</strong>
  <br>
  <sub>MIT License · 2026 mindcarver</sub>
</p>

方案与开工前提：按[计划确认契约](skills/scd-quickdev/references/planning-contract.md)先确认具体技术选择、精确Git计划版本和开工范围，再连续完成普通交付；新选择或实质变更重新确认。纯状态查询不创建开发计划。
