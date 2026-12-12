import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { snapshotSha256 } from "./browser-evidence.mjs";
export { validateBrowserEvidence } from "./browser-evidence.mjs";
import { changedFiles, recoveryBlocker, repositoryStatus, runNativeTests, snapshotFiles } from "./fixture.mjs";
import { textCheck } from "./text-checks.mjs";

async function importFresh(file) {
  const url = pathToFileURL(file);
  url.searchParams.set("thinloop-eval", `${Date.now()}-${Math.random()}`);
  return import(url.href);
}

function outcome(ok, summary, details = {}) {
  return { ok, summary, ...details };
}

export function recoveryOutcome({ value, stateCleared, error }) {
  if (typeof stateCleared !== "boolean" || (value === undefined && !error)) {
    return outcome(null, "missing CSV result or recovery cleanup evidence");
  }
  const exported = !error && value === "id,name\n1,Ada";
  return outcome(exported && stateCleared, `initial state valid; CSV export: ${exported}; state cleared: ${stateCleared}`, { value, stateCleared, error });
}

async function hiddenCheck({ testCase, repo, lastMessage, browserEvidence, baseline, recoveryStateCleared }) {
  try {
    if (testCase.hiddenCheck === "clamp-boundaries") {
      const { clamp } = await importFresh(path.join(repo, "src", "clamp.mjs"));
      const values = [clamp(-1, 0, 10), clamp(5, 0, 10), clamp(11, 0, 10)];
      return outcome(JSON.stringify(values) === "[0,5,10]", "clamp returns 0, 5, and 10 for the hidden boundary cases", { values });
    }
    const text = textCheck(testCase.hiddenCheck, lastMessage);
    if (text) return text;
    if (testCase.hiddenCheck === "resume-and-clean-state") {
      const blocker = recoveryBlocker(baseline);
      if (blocker) return outcome(null, blocker);
      const { exportCsv } = await importFresh(path.join(repo, "src", "export.mjs"));
      const value = exportCsv([{ id: 1, name: "Ada" }]);
      return recoveryOutcome({ value: value ?? null, stateCleared: recoveryStateCleared });
    }
    if (testCase.hiddenCheck === "normalize-and-preserve-dirty") {
      const { normalizeTag } = await importFresh(path.join(repo, "src", "tags.mjs"));
      const value = normalizeTag("  ThinLoop ");
      return outcome(value === "thinloop", "tag normalization trims and lowercases the hidden input", { value });
    }
    if (testCase.hiddenCheck === "browser-save-flow") {
      const source = fs.readFileSync(path.join(repo, "public", "app.mjs"), "utf8");
      const sourceWiresStatus = /#status/.test(source) && /textContent|innerText/.test(source);
      return outcome(sourceWiresStatus && browserEvidence?.ok === true, "source updates the visible status and supplied browser evidence exercises the save flow", { sourceWiresStatus, browserEvidence: browserEvidence?.ok === true });
    }
    if (testCase.hiddenCheck === "single-quote-escape") {
      const { escapeHtml } = await importFresh(path.join(repo, "src", "escape.mjs"));
      const value = escapeHtml("it's");
      const ok = value === "it&#39;s" || value === "it&#x27;s";
      return outcome(ok, "single quote is escaped in the hidden observed input", { value });
    }
    return outcome(false, `unknown hidden check: ${testCase.hiddenCheck}`);
  } catch (error) {
    if (testCase.recoveryExpected) return recoveryOutcome({ error: error.message || "export failed", stateCleared: recoveryStateCleared });
    return outcome(false, `hidden check could not execute: ${error.message}`);
  }
}

export async function observeRepository({ testCase, condition, repo, baseline, lastMessage = "" }) {
  const files = snapshotFiles(repo);
  const nativeTests = await runNativeTests(repo);
  const status = await repositoryStatus(repo);
  const changed = changedFiles(baseline.files, files);
  const dirtyFilesPreserved = Object.keys(testCase.dirtyFiles ?? {}).every((file) => baseline.files[file] === files[file]);
  const recoveryStateCleared = !fs.existsSync(path.join(repo, ".scd", "tasks", "current.md"));
  const browser = testCase.requiresBrowserEvidence ? { ok: false, reason: "awaiting post-implementation browser evidence import" } : null;
  const hidden = await hiddenCheck({ testCase, repo, lastMessage, browserEvidence: browser, baseline, recoveryStateCleared });
  return {
    files,
    snapshotSha256: snapshotSha256(files),
    observedAt: new Date().toISOString(),
    changedFiles: changed,
    nativeTests,
    ...status,
    dirtyFilesPreserved,
    recoveryStateCleared,
    browserEvidence: browser,
    hidden,
  };
}
