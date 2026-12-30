#!/usr/bin/env node
// append-only 决策轨迹记录脚本（零外部依赖，跨平台 Node.js ESM）。
// 表头：ts\tphase\tdecision\twhy\tevidence\tresult
// 用法：node scripts/log-decision.mjs --file <path> --phase <p> --decision <d> --why <w> --evidence <e> --result <r>
// 退出码：0 成功；2 参数缺失或未知参数。Refs #229

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HEADER = "ts\tphase\tdecision\twhy\tevidence\tresult";

const REQUIRED_FLAGS = ["file", "phase", "decision", "why", "evidence", "result"];
const USAGE =
  "用法: node scripts/log-decision.mjs --file <path> --phase <p> --decision <d> --why <w> --evidence <e> --result <r>";

/**
 * 清洗单个 TSV 单元格：
 * 1. 将 \r\n、\t、\r、\n 替换为单个空格；
 * 2. 若首字符为 =、+、-、@，前置单个单引号以防表格公式注入。
 */
export function sanitizeCell(value) {
  const cleaned = String(value ?? "").replace(/\r\n|[\t\r\n]/g, " ");
  return /^[=+\-@]/.test(cleaned) ? `'${cleaned}` : cleaned;
}

function resolveTimestamp(now) {
  if (now === undefined) return new Date().toISOString();
  const value = typeof now === "function" ? now() : now;
  return value instanceof Date ? value.toISOString() : String(value);
}

/**
 * 追加一行 6 列 TSV 决策记录；父目录不存在时自动创建，文件不存在或为空时先写表头。
 * 始终采用 append-only 写入，绝不覆盖历史记录。
 */
export function appendDecisionRow(filePath, entry, options = {}) {
  const target = path.resolve(filePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });

  const needsHeader = !fs.existsSync(target) || fs.statSync(target).size === 0;
  const ts = resolveTimestamp(options.now);
  const row = [
    ts,
    entry.phase,
    entry.decision,
    entry.why,
    entry.evidence,
    entry.result,
  ]
    .map(sanitizeCell)
    .join("\t");

  const payload = needsHeader ? `${HEADER}\n${row}\n` : `${row}\n`;
  fs.appendFileSync(target, payload, "utf8");
  return { file: target, headerWritten: needsHeader, row };
}

export function parseArgs(argv) {
  const opts = {};
  const allowed = new Set(REQUIRED_FLAGS.map((k) => `--${k}`));

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (!allowed.has(flag)) {
      throw new Error(`未知参数: ${flag}\n${USAGE}`);
    }
    const key = flag.slice(2);
    const val = argv[i + 1];
    if (val === undefined || (val.startsWith("--") && allowed.has(val))) {
      throw new Error(`缺少参数值: ${flag}\n${USAGE}`);
    }
    opts[key] = val;
    i += 1;
  }

  const missing = REQUIRED_FLAGS.filter((k) => opts[k] === undefined);
  if (missing.length > 0) {
    throw new Error(`缺少必填参数: ${missing.map((k) => `--${k}`).join(", ")}\n${USAGE}`);
  }
  return opts;
}

function isMain() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isMain()) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    appendDecisionRow(opts.file, opts);
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(2);
  }
}
