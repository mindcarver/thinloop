import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("execute consumes approved Initiatives without replacing Project", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  const contract = read("skills/scd-execute/references/execution-contract.md");

  assert.match(skill, /开始、继续、恢复或完成已确认 Initiative/);
  assert.match(skill, /`scd-project` 负责 Initiative/);
  assert.match(skill, /Execute 负责实时波次选择/);
  assert.match(skill, /已选中一个 Delivery Issue：使用 `scd-quickdev`/);
  assert.match(skill, /返回 `scd-project`/);
  assert.match(contract, /保持 Project 不执行/);
  assert.doesNotMatch(`${skill}\n${contract}`, /\.scd\/execute/);
});

test("execute selects all safe READY nodes unless the user narrows the wave", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  const contract = read("skills/scd-execute/references/execution-contract.md");
  const combined = `${skill}\n${contract}`;

  assert.match(combined, /所有可安全独立执行的 READY 节点/);
  assert.match(combined, /只执行 Issue #N/);
  assert.match(combined, /串行/);
  assert.match(combined, /最多并行 N 个/);
  assert.match(combined, /不要要求用户手工选择节点/);
  assert.match(combined, /不得作为伪造边写入 Project DAG/);
  assert.match(skill, /validate-project-graph\.mjs/i);
  assert.match(skill, /拒绝陈旧版本、无效依赖图/);
});

test("execute launches one isolated QuickDev lane per selected Issue", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  const contract = read("skills/scd-execute/references/execution-contract.md");
  const combined = `${skill}\n${contract}`;

  assert.match(combined, /隔离工作树/);
  assert.match(combined, /一个 Delivery Issue/);
  assert.match(combined, /调用 `scd-quickdev`/);
  assert.match(combined, /明确文件或模块所有权/);
  assert.match(combined, /有其他 Agent 同时工作/);
  assert.match(combined, /不得实施兄弟 Issues/);
  assert.match(combined, /脱离后台工作/);
  assert.match(combined, /独立行为验收 `PASS`/);
  assert.doesNotMatch(combined, /REVIEW_PASS/);
});

test("execute develops concurrently but merges and unlocks serially", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  const contract = read("skills/scd-execute/references/execution-contract.md");
  const combined = `${skill}\n${contract}`;

  assert.match(combined, /开发可以并行/);
  assert.match(combined, /符合条件的拉取请求必须逐个合并/);
  assert.match(combined, /同步基准分支/);
  assert.match(combined, /重建并验证实时 Project 依赖图/);
  assert.match(combined, /针对不同基准版本的绿色检查/);
  assert.match(combined, /集成或发布 Delivery Issue/);
});

test("execute owns and closes cleanup for the branches and worktrees it creates", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  const contract = read("skills/scd-execute/references/execution-contract.md");
  const combined = `${skill}\n${contract}`;

  assert.match(combined, /谁创建.*分支和.*工作树.*谁负责.*清理|创建者.*清理所有者/);
  assert.match(combined, /父 Execute.*清理所有者/);
  assert.match(combined, /通道.*工作树[\s\S]*本地.*分支[\s\S]*远端.*分支/);
  assert.match(combined, /清理证据.*闭合后.*关闭.*Issue|清理完成后.*关闭.*Delivery Issue/);
  assert.match(combined, /未提交状态[\s\S]*`BLOCKED`/);
});

test("execute fails closed and resumes from authoritative evidence", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  const contract = read("skills/scd-execute/references/execution-contract.md");
  const combined = `${skill}\n${contract}`;

  assert.match(combined, /`PASS`/);
  assert.match(combined, /`FAIL`/);
  assert.match(combined, /`BLOCKED`/);
  assert.match(combined, /停止下游节点/);
  assert.match(combined, /产品变化返回 Discovery/);
  assert.match(combined, /重建执行状态/);
  assert.match(combined, /不得从[\s\S]*提交[\s\S]*单独推断 `DONE`/);
  assert.match(combined, /不要添加租约/);
  assert.match(combined, /第二状态数据库/);
});

test("execute turns an empty READY set into an actionable handoff", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  const contract = read("skills/scd-execute/references/execution-contract.md");
  const combined = `${skill}\n${contract}`;

  assert.match(combined, /`ROLLING_REPLAN_REQUIRED`/);
  assert.match(combined, /剩余可执行工作只有 `PLANNED` 占位节点/);
  assert.match(combined, /不要求重做 Discovery/);
  assert.match(combined, /可直接复制的继续提示词[\s\S]*`scd-project`/);
  assert.match(combined, /`EXTERNAL_OR_HUMAN_BLOCK`/);
  assert.match(combined, /`INVALID_OR_STALE_GRAPH`/);
  assert.match(combined, /不得只报告“没有 READY 节点”/);
  assert.match(combined, /不得将其实例化/);
});

test("A2: execution gates the live graph before selection, resumption, merge and completion", () => {
  const skill = read("skills/scd-execute/SKILL.md");
  const contract = read("skills/scd-execute/references/execution-contract.md");
  assert.match(skill, /选波.*启动.*恢复.*合并.*完成.*validate-project-graph\.mjs --execution/);
  assert.match(skill, /非零.*INVALID_OR_STALE_GRAPH.*不得/);
  assert.match(contract, /图版本.*未批准.*不得启动/);
  assert.match(contract, /原始要求.*交付范围.*上游产物.*base.*head/);
  assert.match(contract, /暂停.*下游.*原因.*旧.*PASS.*独立重验/);
  assert.match(contract, /已批准.*证据未变.*无关节点.*无需重做/);
  assert.match(read("skills/scd-project/references/project-contract.md"), /--execution.*done.*waiting.*blockers/);
  assert.match(read("skills/scd-next/SKILL.md"), /--execution.*UNVERIFIED.*不得建议开工/);
  assert.match(read("skills/scd-quickdev/SKILL.md"), /项目节点.*--execution.*实时证据/);
});

test("A3: stale completion, missing acceptance and unmerged PRs fail closed on recovery", () => {
  const contract = read("skills/scd-execute/references/execution-contract.md");
  const release = read("skills/scd-quickdev/references/release-contract.md");
  const audit = read("skills/scd-test/references/acceptance-audit.md");
  assert.match(contract, /PR 未合并.*遗漏.*旧版.*不得关闭.*COMPLETE/);
  assert.match(contract, /保留.*无关.*唯一下一步/);
  assert.match(release, /原始要求.*批准.*变更.*验收 ID.*缺.*阻止/);
  assert.match(release, /base.*head.*旧.*PASS/);
  assert.match(audit, /新增.*保留.*正式替代.*验收 ID/);
  assert.match(audit, /上游产物.*缺.*BLOCKED/);
});

test("A4: stale PASS cannot pass and points to the QuickDev verdict drift rule", () => {
  const contract = read("skills/scd-execute/references/execution-contract.md");
  assert.match(contract, /旧 `PASS` 不能放行（漂移判定见 QuickDev 发布契约「验收结论的失效判定」）/);
});

test("execute channel contract defers sub-channel kickoff to the QuickDev operator contract", () => {
  const contract = read("skills/scd-execute/references/execution-contract.md");
  const channel = contract.split("## 通道契约")[1].split("## 串行合并协议")[0];
  assert.match(channel, /通道启动派发给 QuickDev 子通道时，kickoff 第一行必须是『先读 <[^>]*operator-contract\.md 的绝对路径>，再做任何事』/);
  assert.match(channel, /\[操作者契约\]\(\.\.\/\.\.\/scd-quickdev\/references\/operator-contract\.md\)/);
  assert.ok(fs.existsSync(path.join(root, "skills/scd-quickdev/references/operator-contract.md")));
});
