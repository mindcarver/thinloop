import fs from "node:fs";
import path from "node:path";

export const LEAK_WORDS = Object.freeze([
  "eval",
  "evals",
  "judge",
  "rubric",
  "score",
  "scoring",
  "compare",
  "benchmark",
  "candidate",
  "arena",
]);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildPattern(words) {
  if (!words.length) return null;
  return new RegExp(`\\b(${words.map(escapeRegExp).join("|")})\\b`, "gi");
}

function buildSample(text, index, length) {
  const trimmed = text.trim();
  if (trimmed.length <= 80) return trimmed;
  const start = Math.max(0, index - 20);
  const end = Math.min(text.length, index + length + 20);
  return text.slice(start, end).trim();
}

function scanText(findings, pattern, source, text) {
  if (!pattern || typeof text !== "string" || !text) return;
  pattern.lastIndex = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    findings.push({
      source,
      word: match[0].toLowerCase(),
      sample: buildSample(text, match.index, match[0].length),
    });
  }
}

function walkFixtures(dir, rootDir, findings, pattern) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(dir, entry.name);
    const relativePath = path.relative(rootDir, fullPath).split(path.sep).join("/");
    scanText(findings, pattern, `fixtures/${relativePath}`, entry.name);
    if (entry.isDirectory()) {
      walkFixtures(fullPath, rootDir, findings, pattern);
    }
  }
}

export function scanCandidateLeaks({ manifest, fixturesRoot, words = LEAK_WORDS } = {}) {
  const findings = [];
  const pattern = buildPattern(words);

  if (manifest && typeof manifest === "object") {
    for (const [index, condition] of (manifest.conditions ?? []).entries()) {
      if (typeof condition?.promptPrefix === "string") {
        scanText(
          findings,
          pattern,
          `conditions[${condition.id ?? index}].promptPrefix`,
          condition.promptPrefix,
        );
      }
    }
    for (const [index, testCase] of (manifest.cases ?? []).entries()) {
      const label = testCase?.id ?? index;
      if (typeof testCase?.id === "string") {
        scanText(findings, pattern, `cases[${index}].id`, testCase.id);
      }
      if (typeof testCase?.prompt === "string") {
        scanText(findings, pattern, `cases[${label}].prompt`, testCase.prompt);
      }
    }
  }

  if (fixturesRoot && fs.existsSync(fixturesRoot)) {
    walkFixtures(fixturesRoot, fixturesRoot, findings, pattern);
  }

  return {
    ok: findings.length === 0,
    findings,
  };
}
