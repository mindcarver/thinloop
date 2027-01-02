import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  collectSignals,
  formatText,
} from "../skills/scd-maintenance/scripts/collect-signals.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const collectorScript = path.join(
  root,
  "skills/scd-maintenance/scripts/collect-signals.mjs",
);

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("maintenance is explicitly invoked and supports audit and repair", () => {
  const skill = read("skills/scd-maintenance/SKILL.md");

  assert.match(skill, /适用于用户明确要求检查、清理、统一、现代化或减少/);
  assert.match(skill, /普通功能开发[\s\S]*不得自动调用/);
  assert.match(skill, /\*\*审计：\*\*/);
  assert.match(skill, /\*\*修复：\*\*/);
  assert.match(skill, /\*\*聚焦：\*\*/);
  assert.match(skill, /第一批不超过三个发现/);
  assert.match(skill, /改用 `scd-reengineering`/);
  assert.match(skill, /不负责再工程方向或执行图/);
});

test("maintenance resolves authority instead of assuming code is correct", () => {
  const skill = read("skills/scd-maintenance/SKILL.md");
  const audit = read("skills/scd-maintenance/references/audit-contract.md");

  assert.match(skill, /代码可以执行不代表代码自动正确/);
  assert.match(audit, /\*\*规范契约：\*\*/);
  assert.match(audit, /\*\*可执行行为：\*\*/);
  assert.match(audit, /\*\*说明性材料：\*\*/);
  assert.match(audit, /更新或可执行的产物不会自动成为权威/);
});

test("maintenance findings require evidence and avoid speculative cleanup", () => {
  const skill = read("skills/scd-maintenance/SKILL.md");
  const audit = read("skills/scd-maintenance/references/audit-contract.md");

  assert.match(skill, /精确文件、行号、符号、命令或运行时证据/);
  assert.match(skill, /区分已确认债务和调查线索/);
  assert.match(skill, /不得把风格偏好/);
  assert.match(audit, /文件年龄、提交年龄、模型意见/);
  assert.match(audit, /不得用“全仓库”掩盖部分扫描/);
});

test("maintenance repairs are bounded, coupled, and verified", () => {
  const skill = read("skills/scd-maintenance/SKILL.md");
  const repair = read("skills/scd-maintenance/references/repair-contract.md");

  assert.match(skill, /把有边界的变更交给 `scd-quickdev`/);
  assert.match(skill, /不得自行暂存、提交、推送、发布、部署/);
  assert.match(repair, /修复最多三个/);
  assert.match(repair, /仅文本搜索不能证明/);
  assert.match(repair, /更新每个直接耦合表面/);
  assert.match(repair, /把每个发现标识映射到观察证据/);
});

test("maintenance report template preserves evidence and blind spots", () => {
  const report = read("skills/scd-maintenance/assets/maintenance-report.md");

  assert.match(report, /managed_by: scd-maintenance/);
  assert.match(report, /## 已执行检查/);
  assert.match(report, /## 已确认发现/);
  assert.match(report, /## 调查线索/);
  assert.match(report, /## 检查盲区/);
});

test("collector finds deterministic drift and keeps valid references quiet", () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "scd-maintenance-"));

  try {
    fs.mkdirSync(path.join(fixture, "docs"), { recursive: true });
    fs.mkdirSync(path.join(fixture, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(fixture, "package.json"),
      JSON.stringify({ scripts: { build: "node build.mjs" } }),
    );
    fs.writeFileSync(path.join(fixture, "docs", "existing.md"), "# Existing\n");
    fs.writeFileSync(
      path.join(fixture, "README.md"),
      [
        "[valid](./docs/existing.md)",
        "[missing](./docs/removed.md)",
        "```markdown",
        "[template](./docs/template-placeholder.md)",
        "```",
        "```bash",
        "npm run build",
        "npm run vanished",
        "```",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(fixture, "src", "index.js"),
      "// TODO: remove compatibility shim after v2\n",
    );

    const result = collectSignals(fixture);
    const messages = result.findings.map((finding) => finding.message);

    assert.ok(messages.some((message) => message.includes("removed.md")));
    assert.ok(messages.some((message) => message.includes("vanished")));
    assert.ok(messages.some((message) => message.includes("compatibility shim")));
    assert.ok(!messages.some((message) => message.includes("existing.md")));
    assert.ok(!messages.some((message) => message.includes("template-placeholder.md")));
    assert.ok(!messages.some((message) => message.endsWith(": build")));
    assert.match(formatText(result), /Repository maintenance signals/);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

test("维护只凭证据判断简化条件", () => {
  const text = read("skills/scd-maintenance/SKILL.md");
  assert.match(text, /已触发.*未触发.*证据不足.*不自动修复/);
});

test("A2: maintenance defines per-claim prose audit, byte accounting, coupled-test check, and existing ablation entrypoint", () => {
  const skill = read("skills/scd-maintenance/SKILL.md");
  const audit = read("skills/scd-maintenance/references/audit-contract.md");
  const repair = read("skills/scd-maintenance/references/repair-contract.md");

  // 聚焦入口与短单文件免消融出口
  assert.match(skill, /Agent\s*散文审计/);
  assert.match(audit, /单短文件|单一短文件/);
  assert.match(audit, /免消融|跳过消融|不做.*消融/);

  // 字节前后对照 + 逐条 claim 三分法
  assert.match(audit, /字节/);
  assert.match(audit, /逐条声明|逐条\s*claim/);
  assert.match(audit, /复述代码\/类型\/检查/);
  assert.match(audit, /可机械强制/);
  assert.match(audit, /不可编码判断/);

  // 耦合契约测试 + 先证红再删重复散文 + 无真实执行代码禁删安全/运行护栏
  assert.match(repair, /耦合契约测试|耦合测试断言/);
  assert.match(repair, /历史违例[\s\S]*红/);
  assert.match(repair, /禁止在检查旁保留重复散文|删除被取代的重复散文/);
  assert.match(repair, /真实执行代码[\s\S]*不得删除/);

  // 引用既有盲评消融入口与预注册门槛，不另造框架
  assert.match(audit, /evals\/delivery\/comparison\.mjs/);
  assert.match(audit, /evals\/delivery\/ablation-conditions\.mjs/);
  assert.match(audit, /预注册/);
  assert.match(audit, /不另造/);
});

test("A3: collector audits AGENTS.md scd-agents-rules block and reports documentationBytes", () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "scd-maintenance-rules-"));
  const docs = {
    "README.md": "# Demo\n",
    "AGENTS.md": [
      "# Outside Block",
      "- 这条块外文本（来源：外部；强制：无（待提升））（例外：原因 / 到期：2020-01-01 / 批准人：alice）",
      "",
      "<!-- scd-agents-rules:start -->",
      "<!-- 由 scd-agents-rules 管理；每条一行，附来源与执行者；块外内容不受影响。-->",
      "",
      "- 合法规则带执行者。（来源：Issue #1；强制：tests/a.test.mjs）",
      "- 待提升规则无执行者。（来源：Issue #2；强制：无（待提升））",
      "- 旧格式规则缺执行者。（来源：对话 2026-01-01）",
      "- 过期例外规则。（来源：Issue #3；强制：tests/b.test.mjs；例外：临时兼容 / 到期：2020-01-01 / 批准人：bob）",
      "- 有效例外规则。（来源：Issue #4；强制：tests/c.test.mjs；例外：过渡期 / 到期：2099-12-31 / 批准人：carol）",
      "<!-- scd-agents-rules:end -->",
      "",
    ].join("\n"),
  };

  try {
    for (const [file, content] of Object.entries(docs)) {
      fs.writeFileSync(path.join(fixture, file), content, "utf8");
    }
    const expectedDocBytes =
      Buffer.byteLength(docs["README.md"], "utf8") +
      Buffer.byteLength(docs["AGENTS.md"], "utf8");

    const result = collectSignals(fixture, { today: "2026-12-30" });
    assert.equal(result.inventory.documentationBytes, expectedDocBytes);

    const agentsFindings = result.findings.filter((f) => f.file === "AGENTS.md");
    assert.equal(
      agentsFindings.length,
      3,
      `expected exactly 3 AGENTS.md rule-block findings, got: ${JSON.stringify(agentsFindings)}`,
    );

    const byLine = new Map(agentsFindings.map((f) => [f.line, f]));
    assert.ok(byLine.has(8), "must flag 无（待提升） on line 8");
    assert.match(byLine.get(8).message, /无（待提升）/);
    assert.equal(byLine.get(8).confidence, "lead");

    assert.ok(byLine.has(9), "must flag missing 强制： on line 9");
    assert.match(byLine.get(9).message, /强制：/);

    assert.ok(byLine.has(10), "must flag expired exception on line 10");
    assert.match(byLine.get(10).message, /2020-01-01/);
    assert.match(byLine.get(10).message, /过期/);

    // 块外 (line 2)、合法带执行者 (line 7)、有效例外 (line 11) 均不得误报
    assert.ok(!byLine.has(2), "must ignore text outside scd-agents-rules marker block");
    assert.ok(!byLine.has(7), "must keep valid enforced rule quiet");
    assert.ok(!byLine.has(11), "must keep unexpired exception quiet");

    // CLI --today 参数同样可用
    const cli = spawnSync(
      process.execPath,
      [collectorScript, "--root", fixture, "--format", "json", "--today", "2026-12-30"],
      { encoding: "utf8" },
    );
    assert.equal(cli.status, 0, cli.stderr);
    const parsed = JSON.parse(cli.stdout);
    assert.equal(parsed.inventory.documentationBytes, expectedDocBytes);
    assert.equal(parsed.findings.filter((f) => f.file === "AGENTS.md").length, 3);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

test("A3 boundary: collector skips repositories without AGENTS.md or marker block cleanly", () => {
  const noAgents = fs.mkdtempSync(path.join(os.tmpdir(), "scd-maintenance-empty-"));
  const noMarker = fs.mkdtempSync(path.join(os.tmpdir(), "scd-maintenance-nomark-"));

  try {
    fs.writeFileSync(path.join(noAgents, "README.md"), "# Empty\n", "utf8");
    const r1 = collectSignals(noAgents, { today: "2026-12-30" });
    assert.equal(r1.inventory.documentationBytes, Buffer.byteLength("# Empty\n", "utf8"));
    assert.equal(r1.findings.filter((f) => f.file === "AGENTS.md").length, 0);

    const agentsContent = "# Project Rules\n- Keep things tidy.\n";
    fs.writeFileSync(path.join(noMarker, "AGENTS.md"), agentsContent, "utf8");
    const r2 = collectSignals(noMarker, { today: "2026-12-30" });
    assert.equal(r2.inventory.documentationBytes, Buffer.byteLength(agentsContent, "utf8"));
    assert.equal(r2.findings.filter((f) => f.file === "AGENTS.md").length, 0);
  } finally {
    fs.rmSync(noAgents, { recursive: true, force: true });
    fs.rmSync(noMarker, { recursive: true, force: true });
  }
});

test("Issue #234 E3: collect-signals hardens expiry regex, calendar validation, --today parsing, and rules-block colon", () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "scd-maintenance-e3-"));
  const agentsContent = [
    "<!-- scd-agents-rules:start -->",
    "- 半角冒号过期。（来源：Issue #10；强制：tests/x.test.mjs；例外：临时 / 到期:2020-01-02 / 批准人：alice）",
    "- 同行双例外第二个过期。（来源：Issue #11；强制：tests/y.test.mjs；例外1：a / 到期：2099-12-31 / 批准人：a；例外2：b / 到期:2020-03-04 / 批准人：b）",
    "- 非法公历日。（来源：Issue #12；强制：tests/z.test.mjs；例外：写错 / 到期：2026-02-30 / 批准人：bob）",
    "- 非法月份日。（来源：Issue #13；强制：tests/w.test.mjs；例外：写错 / EXPIRES: 2026-13-01 / 批准人：bob）",
    "- 合法闰年与未过期。（来源：Issue #14；强制：tests/v.test.mjs；例外：a / 到期：2026-12-30 / 批准人：c；例外2：b / 到期 2099-01-01 / 批准人：d）",
    "- 英文大小写过期。（来源：Issue #15；强制：tests/u.test.mjs；例外：old / EXPIRES: 2025-12-31 / 批准人：e）",
    "<!-- scd-agents-rules:end -->",
    "",
  ].join("\n");

  try {
    fs.writeFileSync(path.join(fixture, "AGENTS.md"), agentsContent, "utf8");
    const result = collectSignals(fixture, { today: "2026-12-30" });
    const findings = result.findings.filter((f) => f.file === "AGENTS.md");
    const byLine = new Map();
    for (const f of findings) {
      const list = byLine.get(f.line) ?? [];
      list.push(f);
      byLine.set(f.line, list);
    }

    // 第 2 行：半角 到期: 过期
    assert.equal(byLine.get(2)?.length, 1, "must flag half-width 到期: expired exception");
    assert.match(byLine.get(2)[0].message, /2020-01-02/);
    assert.match(byLine.get(2)[0].message, /过期/);

    // 第 3 行：同行双例外，第二个过期
    assert.equal(byLine.get(3)?.length, 1, "must flag second expired exception on same line");
    assert.match(byLine.get(3)[0].message, /2020-03-04/);
    assert.match(byLine.get(3)[0].message, /过期/);

    // 第 4 行：非法公历日 2026-02-30
    assert.equal(byLine.get(4)?.length, 1, "must flag invalid calendar date 2026-02-30");
    assert.match(byLine.get(4)[0].id, /^MAINT-/);
    assert.match(byLine.get(4)[0].message, /2026-02-30/);
    assert.match(byLine.get(4)[0].message, /非法例外日期/);
    assert.doesNotMatch(byLine.get(4)[0].message, /已过期/);

    // 第 5 行：非法公历日 2026-13-01
    assert.equal(byLine.get(5)?.length, 1, "must flag invalid calendar date 2026-13-01");
    assert.match(byLine.get(5)[0].id, /^MAINT-/);
    assert.match(byLine.get(5)[0].message, /2026-13-01/);
    assert.match(byLine.get(5)[0].message, /非法例外日期/);

    // 第 6 行：当天到期与未过期均保持安静
    assert.equal(byLine.get(6)?.length ?? 0, 0, "valid unexpired exceptions must stay quiet");

    // 第 7 行：大小写不敏感 EXPIRES: 过期
    assert.equal(byLine.get(7)?.length, 1, "must flag case-insensitive EXPIRES:");
    assert.match(byLine.get(7)[0].message, /2025-12-31/);
    assert.match(byLine.get(7)[0].message, /过期/);

    // 非法 --today（API 与 CLI）
    assert.throws(() => collectSignals(fixture, { today: "2026-02-30" }), /calendar|date|YYYY-MM-DD|非法|无效/i);

    const cliInvalidDate = spawnSync(
      process.execPath,
      [collectorScript, "--root", fixture, "--today", "2026-02-30"],
      { encoding: "utf8" },
    );
    assert.equal(cliInvalidDate.status, 2, `expected exit 2 for invalid --today, got ${cliInvalidDate.status}`);

    // --today 位于末尾缺值
    const cliMissingAtEnd = spawnSync(
      process.execPath,
      [collectorScript, "--root", fixture, "--today"],
      { encoding: "utf8" },
    );
    assert.equal(cliMissingAtEnd.status, 2, `expected exit 2 for trailing --today, got ${cliMissingAtEnd.status}`);

    // --today 后接另一个 -- flag 缺值
    const cliMissingBeforeFlag = spawnSync(
      process.execPath,
      [collectorScript, "--today", "--format", "json"],
      { encoding: "utf8" },
    );
    assert.equal(cliMissingBeforeFlag.status, 2, `expected exit 2 for --today before flag, got ${cliMissingBeforeFlag.status}`);

    // rules-block.md 统一全角 到期：YYYY-MM-DD
    const rulesBlock = read("skills/scd-agents-rules/assets/rules-block.md");
    assert.match(rulesBlock, /到期：YYYY-MM-DD/);
    assert.doesNotMatch(rulesBlock, /到期\s+YYYY-MM-DD/);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});
