import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("授权两档：自主档默认关闭且枚举封闭，必须确认档不被覆盖（修订 1）", () => {
  const planning = read("skills/scd-quickdev/references/planning-contract.md");
  assert.match(planning, /\*\*授权自主档\*\*（默认关闭，用户可显式授予）/);
  for (const item of ["局部代码组织", "复用已有工具函数", "测试文件位置", "常规测试策略", "与现有设计模式一致的实现细节"]) {
    assert.match(planning, new RegExp(item));
  }
  assert.match(planning, /不逐项询问[\s\S]*?用户随时可一句话收紧/);
  assert.match(planning, /\*\*必须确认档\*\*（始终有效，授权自主档不覆盖）/);
  for (const item of ["产品行为歧义", "新增重要依赖", "公共\/共享接口变更", "数据模型与迁移", "权限\/支付\/生产部署"]) {
    assert.match(planning, new RegExp(item));
  }
  assert.match(planning, /均由用户确认，不以可逆、惯例或模型自信代选/);
});

test("L1 两档：轻量免精确版本批准，范围扩大即升级（修订 3）", () => {
  const planning = read("skills/scd-quickdev/references/planning-contract.md");
  const skill = read("skills/scd-quickdev/SKILL.md");
  assert.match(planning, /L1 轻量（局部 Bug\/小交互\/单点小功能，无共享契约与数据模型变更）/);
  assert.match(planning, /免持久计划目录与精确 Git 版本批准[\s\S]*?实施中发现范围扩大立即升级 L1 标准/);
  assert.match(planning, /L1 标准（常规单功能\/含关键行为或 UI 变更）/);
  assert.match(skill, /L1 分轻量\/标准两档/);
  assert.match(skill, /L1 标准与 L2 均须精确Git版本批准/);
});

test("免验收白名单：三条件机器可判、熔断、Thinloop 与 L2 永不适用（修订 2）", () => {
  const release = read("skills/scd-quickdev/references/release-contract.md");
  const whitelist = release.split("| 白名单例外 |")[1]?.split("\n")[0] ?? "";
  assert.ok(whitelist.length > 0, "白名单例外行存在");
  for (const condition of ["纯展示组件\/样式\/文案", "无任何业务逻辑、测试断言、配置或脚本逻辑变更", "不触及共享契约、数据库迁移、人格\/提示词资产、依赖清单", "浏览器视觉证据"]) {
    assert.match(whitelist, new RegExp(condition));
  }
  assert.match(whitelist, /不得以「Agent 自觉低风险」替代判定/);
  assert.match(whitelist, /熔断[\s\S]*?该仓库免调用资格立即收回/);
  assert.match(whitelist, /Thinloop 仓库自身与全部 L2 任务永不适用本行/);
  // 差异行保留对行为/断言变更的 100% 强制。
  assert.match(release, /任何代码行为\/测试断言\/配置\/脚本逻辑变更都不例外，100% 强制调用独立新上下文子 Agent/);
});

test("单通道直接交付路径：限 L0 与白名单 L1 轻量，不得跳过页面验收与人工门（修订 4）", () => {
  const release = read("skills/scd-quickdev/references/release-contract.md");
  assert.match(release, /L0 与满足「白名单例外」全部条件的 L1 轻量任务，允许主 Agent 单通道直接交付/);
  assert.match(release, /单通道交付仍须完成三本账、页面验收门（涉及页面时）与合并后清理核对/);
  assert.match(release, /不得以单通道名义跳过高风险人工门/);
});

test("质量红线：检出能力为硬门，耗时数据不构成跳过验收依据（修订 5）", () => {
  const planning = read("skills/scd-quickdev/references/planning-contract.md");
  assert.match(planning, /任何效率导向路径（授权自主档、L1 轻量、白名单免验收、单通道交付）不得以跳过验证换取速度/);
  assert.match(planning, /预设缺陷检出能力与高风险授权边界是硬门/);
  assert.match(planning, /耗时数据用于定位瓶颈，不构成跳过验收的依据/);
});

test("既有强制边界未被削弱：例外行原文、强制验收缺证、仓库更严优先全部保留", () => {
  const release = read("skills/scd-quickdev/references/release-contract.md");
  assert.match(release, /仅限普通消费者仓库的 L0 纯文档、注释或纯文案无行为改动/);
  assert.match(release, /仓库有更严要求则优先执行。Thinloop 依 `AGENTS\.md`，即使纯文档也强制独立验收/);
  assert.match(release, /强制验收缺证[\s\S]*?不得以父 Agent 或实施者自检代替独立验收，不得合并/);
  assert.match(release, /严禁对 `P0` 关键行为、高风险人工门或未获用户明示批准的缺口使用 `WAIVED`/);
});
