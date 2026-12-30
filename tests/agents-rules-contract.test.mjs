import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("agents-rules is explicit-only and supports capture, review, and maintenance", () => {
  const skill = read("skills/scd-agents-rules/SKILL.md");

  assert.match(skill, /仅在用户明确请求时运行/);
  assert.match(skill, /普通开发期间不得自动调用/);
  assert.match(skill, /\*\*整理：\*\*/);
  assert.match(skill, /\*\*审阅：\*\*/);
  assert.match(skill, /\*\*维护：\*\*/);
});

test("agents-rules admits only cross-task repository-wide rules and rejects the rest to knowledge", () => {
  const skill = read("skills/scd-agents-rules/SKILL.md");
  const contract = read(
    "skills/scd-agents-rules/references/rules-contract.md",
  );

  for (const gate of ["跨任务成立", "适用整个仓库", "一句话可执行", "不重复、不冲突"]) {
    assert.match(skill, new RegExp(gate));
  }
  assert.match(skill, /建议改走 `scd-knowledge`/);
  assert.match(contract, /四条，缺一即拒绝/);
  assert.match(contract, /不得静默丢弃/);
  assert.match(contract, /局部约束建议写入该模块附近或交给 `scd-knowledge`/);
});

test("agents-rules never picks a side in conflicts and requires confirmation before writing", () => {
  const skill = read("skills/scd-agents-rules/SKILL.md");
  const contract = read(
    "skills/scd-agents-rules/references/rules-contract.md",
  );

  assert.match(skill, /不自动择一/);
  assert.match(skill, /展示双方原文、证据与边界差异待用户选择/);
  assert.match(skill, /请求一次明确确认/);
  assert.match(contract, /不得悄悄择一或合并/);
});

test("agents-rules writes only inside its marker block and leaves generated content untouched", () => {
  const skill = read("skills/scd-agents-rules/SKILL.md");
  const contract = read(
    "skills/scd-agents-rules/references/rules-contract.md",
  );
  const block = read("skills/scd-agents-rules/assets/rules-block.md");

  assert.match(skill, /标记块/);
  assert.match(skill, /thinloop-routing-kernel:start/);
  assert.match(skill, /`# Thinloop Delivery Default` 等产品内容时一律只读/);
  assert.match(skill, /不触碰块外任何字节/);
  assert.match(contract, /thinloop-routing-kernel:start[\s\S]*只读/);
  assert.match(contract, /本技能唯一可写区域/);
  assert.match(contract, /块外字节保持完全不变/);
  assert.match(block, /^<!-- scd-agents-rules:start -->$/m);
  assert.match(block, /^<!-- scd-agents-rules:end -->$/m);
  assert.match(block, /（来源：/);
});

test("agents-rules records an enforcer on every repository rule line", () => {
  const block = read("skills/scd-agents-rules/assets/rules-block.md");
  const agents = read("AGENTS.md");
  const match = agents.match(
    /<!-- scd-agents-rules:start -->([\s\S]*?)<!-- scd-agents-rules:end -->/,
  );
  assert.ok(match, "AGENTS.md must contain the scd-agents-rules marker block");

  const ruleLines = match[1]
    .split("\n")
    .filter((line) => line.startsWith("- "));
  assert.ok(ruleLines.length >= 2, "marker block must keep its rules");
  for (const line of ruleLines) {
    assert.match(
      line,
      /（来源：.+；强制：.+）$/,
      `rule line must record source and enforcer: ${line}`,
    );
  }

  assert.match(block, /^- .*（来源：.+；强制：.+）$/m);
  assert.match(block, /附来源与执行者/);
});

test("agents-rules stages the target file but never commits or pushes", () => {
  const skill = read("skills/scd-agents-rules/SKILL.md");
  const contract = read(
    "skills/scd-agents-rules/references/rules-contract.md",
  );

  assert.match(skill, /`git add <目标文件>`/);
  assert.match(skill, /不提交、不推送/);
  assert.match(skill, /目标不在 Git 仓库内时跳过暂存并如实说明/);
  assert.match(contract, /写入成功后执行 `git add <目标文件>`/);
  assert.match(contract, /不提交、不推送/);
  assert.match(contract, /写入失败[\s\S]*阻塞并报告/);
});

test("agents-rules refuses secrets and reports unverified evidence", () => {
  const contract = read(
    "skills/scd-agents-rules/references/rules-contract.md",
  );

  assert.match(contract, /凭据、令牌、密码、Cookie、身份验证头和私钥/);
  assert.match(contract, /脱敏使规则失去意义时拒绝写入/);
  assert.match(contract, /仅存在不能证明行为声明/);
  assert.match(contract, /写入失败（目标不可写/);
});

test("agents-rules is registered as the sixteenth governed skill on every surface", () => {
  const kernel = JSON.parse(read("config/routing-kernel.json"));
  const governance = kernel.routes.find(({ id }) => id === "explicit-governance");
  const platform = read("config/platform-capabilities.json");
  const readme = read("README.md");

  assert.ok(governance.skills.includes("scd-agents-rules"));
  assert.ok(governance.markdown.includes("`scd-agents-rules`"));
  assert.ok(!platform.includes("十五"));
  assert.match(readme, /## 完整十六 Skill 目录 \/ FULL CATALOG/);
  assert.match(readme, /\[Agents Rules\]\(\.\/skills\/scd-agents-rules\/SKILL\.md\)/);
  assert.match(readme, /assets\/flows\/scd-agents-rules\.svg/);
  assert.ok(fs.existsSync(path.join(root, "assets/flows/scd-agents-rules.svg")));
  assert.ok(fs.existsSync(path.join(root, "skills/scd-agents-rules/agents/openai.yaml")));
});

test("A1: agents-rules enforces class-of-2 structural promotion, red-on-past-mistake gate, zero duplicate prose, and exception triad", () => {
  const skill = read("skills/scd-agents-rules/SKILL.md");
  const contract = read(
    "skills/scd-agents-rules/references/rules-contract.md",
  );
  const block = read("skills/scd-agents-rules/assets/rules-block.md");

  // 2 次成类归并
  assert.match(skill, /2\s*次/);
  assert.match(contract, /同类[\s\S]*2\s*次|重复[\s\S]*成类/);

  // 四级优先修复（架构 → 类型/检查 → 测试 → 文档）+ 为何未选更高层
  assert.match(contract, /为何未选更高层/);
  assert.match(skill, /为何未选更高层/);

  // 历史违例证红门禁与本地/CI 同命令
  assert.match(contract, /历史违例/);
  assert.match(contract, /先红|证红/);
  assert.match(contract, /本地与\s*CI[\s\S]*同一命令|本地\/CI[\s\S]*同命令/);

  // 禁止在检查旁保留重复散文；无真实执行代码不得删安全/运行护栏
  assert.match(contract, /禁止在检查旁保留重复散文/);
  assert.doesNotMatch(contract, /再视情况保留或精简规则文本/);
  assert.match(contract, /真实执行代码[\s\S]*验证通过后/);

  // 规则例外三要素：原因 / 到期：YYYY-MM-DD / 批准人
  assert.match(contract, /原因/);
  assert.match(contract, /到期：YYYY-MM-DD/);
  assert.match(contract, /批准人/);
  assert.match(block, /例外：.*到期\s*YYYY-MM-DD.*批准人/);
});
