import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureDir, parseArgs, sha256 } from "../../discovery/runner/lib.mjs";
import { createRedactor, scanTree } from "../../discovery/runner/redact.mjs";
import { restoreBrowserEvidence } from "./browser-evidence.mjs";
import { reportMarkdown } from "./report.mjs";
import { aggregateResults, scoreObservation, scoringVersion, SCORING_VERSION } from "./scoring.mjs";

const args = parseArgs(process.argv.slice(2));
if (!args.run) throw new Error("--run <saved-run-directory> is required");
const runRoot = path.resolve(args.run);
const runManifest = JSON.parse(fs.readFileSync(path.join(runRoot, "manifest.json"), "utf8"));
const observationsRoot = path.join(runRoot, "observations");
const observations = fs.readdirSync(observationsRoot)
  .filter((file) => file.endsWith(".json"))
  .sort()
  .map((file) => JSON.parse(fs.readFileSync(path.join(observationsRoot, file), "utf8")));
const cases = new Map(runManifest.definition.cases.map((testCase) => [testCase.id, testCase]));
const declared = runManifest.scoringVersion;
const versions = new Set(observations.map(({ scoringVersion: version = declared }) => scoringVersion(version)));
if (declared !== undefined) versions.add(scoringVersion(declared));
if (versions.size !== 1) throw new Error("expected one source scoring version");
const [sourceScoringVersion] = versions;
const derived = args["scoring-version"] !== undefined;
const targetScoringVersion = derived ? scoringVersion(args["scoring-version"]) : sourceScoringVersion;
if (derived && (targetScoringVersion !== SCORING_VERSION || args["browser-evidence"])) {
  throw new Error(`explicit replay supports --scoring-version ${SCORING_VERSION} only; import browser evidence separately`);
}
const evidenceFile = args["browser-evidence"] ? path.resolve(args["browser-evidence"]) : undefined;
const evidence = evidenceFile ? JSON.parse(fs.readFileSync(evidenceFile, "utf8")) : undefined;
if (evidence && (evidence.schemaVersion !== 2 || evidence.runId !== runManifest.runId || !observations.some((observation) => observation.caseId === evidence.caseId) ||
  !Array.isArray(evidence.observations) || evidence.observations.length === 0 || evidence.observations.some((item) => !observations.some((observation) => observation.caseId === evidence.caseId && observation.condition === item?.condition)))) {
  throw new Error("browser evidence schema/run/case/condition binding is invalid");
}
const results = observations.map((observation) => {
  const testCase = cases.get(observation.caseId);
  if (!testCase) throw new Error(`unknown saved case: ${observation.caseId}`);
  if (!observation.final) return scoreObservation(observation, testCase, targetScoringVersion);
  const restored = restoreBrowserEvidence({ observation, testCase, runRoot, runId: runManifest.runId,
    evidence: evidence?.caseId === observation.caseId && evidence.observations.some((item) => item?.condition === observation.condition) ? evidence : undefined, evidenceRoot: evidenceFile && path.dirname(evidenceFile) });
  return scoreObservation(restored, testCase, targetScoringVersion);
});
const leaks = scanTree(runRoot, createRedactor({ auth: {}, userProfile: os.homedir() }));
const summary = aggregateResults({ results, leaks });
const json = `${JSON.stringify({ run: runManifest, sourceScoringVersion, targetScoringVersion, summary, results }, null, 2)}\n`;
const markdown = reportMarkdown({ runManifest, summary, results, rescore: true, sourceScoringVersion });
const archive = (data, report) => path.join(runRoot, "derived", `${targetScoringVersion}-${sha256(data + report)}`);
const output = ensureDir(archive(json, markdown));
for (const [name, content] of [["rescore.json", json], ["rescore-report.md", markdown]]) {
  const file = path.join(output, name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, content, { flag: "wx" });
  else if (fs.readFileSync(file, "utf8") !== content) throw new Error(`derived report changed: ${file}`);
}
// Retain default CLI compatibility for browser imports. Only refresh a latest
// copy if both previous files are already archived; never replace legacy runs.
const latest = ["rescore.json", "rescore-report.md"].map((name) => path.join(runRoot, name));
function canRefreshLatest() {
  if (!latest.some(fs.existsSync)) return true;
  if (!latest.every(fs.existsSync)) return false;
  const previous = latest.map((file) => fs.readFileSync(file, "utf8"));
  const directory = archive(...previous);
  return latest.every((file, index) => {
    const archived = path.join(directory, path.basename(file));
    return fs.existsSync(archived) && fs.readFileSync(archived, "utf8") === previous[index];
  });
}
if (!derived && canRefreshLatest()) {
  fs.writeFileSync(latest[0], json);
  fs.writeFileSync(latest[1], markdown);
}
process.stdout.write(`${summary.status} rescored ${results.length} observations: ${output}\n`);
if (summary.status === "FAIL") process.exitCode = 1;
if (summary.status === "BLOCKED") process.exitCode = 2;
