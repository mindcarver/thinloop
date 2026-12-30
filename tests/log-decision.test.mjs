import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  HEADER,
  appendDecisionRow,
  sanitizeCell,
} from "../scripts/log-decision.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scriptPath = path.join(root, "scripts", "log-decision.mjs");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "thinloop-log-decision-"));
}

function readLines(filePath) {
  return fs
    .readFileSync(filePath, "utf8")
    .split("\n")
    .filter((line) => line.length > 0);
}

test("exports the 6-column TSV header", () => {
  assert.equal(HEADER, "ts\tphase\tdecision\twhy\tevidence\tresult");
});

test("sanitizeCell replaces tabs, CR, and LF with single spaces", () => {
  assert.equal(sanitizeCell("a\tb\rc\nd"), "a b c d");
  assert.equal(sanitizeCell("line1\r\nline2"), "line1 line2");
  assert.equal(sanitizeCell("clean text"), "clean text");
  assert.equal(sanitizeCell(""), "");
  assert.equal(sanitizeCell(undefined), "");
  assert.equal(sanitizeCell(null), "");
});

test("sanitizeCell neutralizes all four formula injection prefixes", () => {
  for (const [input, expected] of [
    ["=SUM(A1:A2)", "'=SUM(A1:A2)"],
    ["+cmd|'/C calc'!A0", "'+cmd|'/C calc'!A0"],
    ["-1+2", "'-1+2"],
    ["@SUM(1+1)", "'@SUM(1+1)"],
  ]) {
    assert.equal(sanitizeCell(input), expected, `prefix check for ${input}`);
  }
  assert.equal(sanitizeCell("normal=value"), "normal=value");
  assert.equal(sanitizeCell("a-b"), "a-b");
});

test("appendDecisionRow creates parent directories and writes header on first write", () => {
  const dir = makeTempDir();
  try {
    const file = path.join(dir, "nested", "logs", "decisions.tsv");
    const ts = "2026-12-30T10:00:00.000Z";
    appendDecisionRow(
      file,
      {
        phase: "start",
        decision: "init session",
        why: "cross-session boundary",
        evidence: "issue #229",
        result: "ok",
      },
      { now: () => new Date(ts) },
    );

    const lines = readLines(file);
    assert.equal(lines.length, 2);
    assert.equal(lines[0], HEADER);
    assert.equal(
      lines[1],
      `${ts}\tstart\tinit session\tcross-session boundary\tissue #229\tok`,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("appendDecisionRow appends without duplicating header or overwriting history", () => {
  const dir = makeTempDir();
  try {
    const file = path.join(dir, "decisions.tsv");
    appendDecisionRow(
      file,
      {
        phase: "start",
        decision: "first",
        why: "w1",
        evidence: "e1",
        result: "r1",
      },
      { now: "2026-12-30T10:00:00.000Z" },
    );
    appendDecisionRow(
      file,
      {
        phase: "design",
        decision: "=injected\twith\nnewline\rhere",
        why: "+plus",
        evidence: "-minus",
        result: "@at",
      },
      { now: new Date("2026-12-30T10:05:00.000Z") },
    );

    const lines = readLines(file);
    assert.equal(lines.length, 3);
    assert.equal(lines[0], HEADER);
    assert.equal(lines[1], "2026-12-30T10:00:00.000Z\tstart\tfirst\tw1\te1\tr1");
    assert.equal(
      lines[2],
      "2026-12-30T10:05:00.000Z\tdesign\t'=injected with newline here\t'+plus\t'-minus\t'@at",
    );
    for (const line of lines) {
      assert.equal(line.split("\t").length, 6, `expected 6 TSV columns: ${line}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("appendDecisionRow writes header when existing file is empty (0 bytes)", () => {
  const dir = makeTempDir();
  try {
    const file = path.join(dir, "empty.tsv");
    fs.writeFileSync(file, "", "utf8");
    appendDecisionRow(
      file,
      {
        phase: "start",
        decision: "after empty",
        why: "test",
        evidence: "0 bytes",
        result: "ok",
      },
      { now: "2026-12-30T10:10:00.000Z" },
    );
    const lines = readLines(file);
    assert.equal(lines.length, 2);
    assert.equal(lines[0], HEADER);
    assert.equal(
      lines[1],
      "2026-12-30T10:10:00.000Z\tstart\tafter empty\ttest\t0 bytes\tok",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI writes and appends rows end-to-end with phase=start and sanitization", () => {
  const dir = makeTempDir();
  try {
    const file = path.join(dir, "sub", "decisions.tsv");
    const first = spawnSync(
      process.execPath,
      [
        scriptPath,
        "--file",
        file,
        "--phase",
        "start",
        "--decision",
        "kickoff",
        "--why",
        "new session",
        "--evidence",
        "issue #229",
        "--result",
        "started",
      ],
      { encoding: "utf8" },
    );
    assert.equal(first.status, 0, first.stderr);

    const second = spawnSync(
      process.execPath,
      [
        scriptPath,
        "--file",
        file,
        "--phase",
        "verify",
        "--decision",
        "=bad\tcell\r\nnext",
        "--why",
        "+risk",
        "--evidence",
        "-check",
        "--result",
        "@ok",
      ],
      { encoding: "utf8" },
    );
    assert.equal(second.status, 0, second.stderr);

    const lines = readLines(file);
    assert.equal(lines.length, 3);
    assert.equal(lines[0], HEADER);

    const cols1 = lines[1].split("\t");
    assert.equal(cols1.length, 6);
    assert.match(cols1[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.deepEqual(cols1.slice(1), [
      "start",
      "kickoff",
      "new session",
      "issue #229",
      "started",
    ]);

    const cols2 = lines[2].split("\t");
    assert.equal(cols2.length, 6);
    assert.match(cols2[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.deepEqual(cols2.slice(1), [
      "verify",
      "'=bad cell next",
      "'+risk",
      "'-check",
      "'@ok",
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI exits with code 2 and prints usage to stderr on missing or unknown flags", () => {
  const dir = makeTempDir();
  try {
    const file = path.join(dir, "decisions.tsv");
    const cases = [
      { label: "no args", args: [] },
      {
        label: "missing --result",
        args: [
          "--file",
          file,
          "--phase",
          "start",
          "--decision",
          "d",
          "--why",
          "w",
          "--evidence",
          "e",
        ],
      },
      {
        label: "unknown flag",
        args: [
          "--file",
          file,
          "--phase",
          "start",
          "--decision",
          "d",
          "--why",
          "w",
          "--evidence",
          "e",
          "--result",
          "r",
          "--bogus",
          "x",
        ],
      },
      {
        label: "missing flag value",
        args: ["--file"],
      },
      {
        label: "positional argument",
        args: ["unexpected"],
      },
    ];

    for (const { label, args } of cases) {
      const res = spawnSync(process.execPath, [scriptPath, ...args], {
        encoding: "utf8",
      });
      assert.equal(res.status, 2, `${label}: expected exit 2, got ${res.status}`);
      assert.match(res.stderr, /用法|usage/i, `${label}: expected usage on stderr`);
    }
    assert.equal(fs.existsSync(file), false, "failed CLI calls must not create output file");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
