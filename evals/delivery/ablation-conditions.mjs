import { loadManifest } from "../thinloop/runner/manifest.mjs";

// Five-arm ablation for the delivery comparison. The three published arms are referenced
// from evals/thinloop/manifest.json at run time (never copied), so the three-arm evaluation
// and its validator stay untouched. The two b-* arms reuse the thinloop skill list.
export const ABLATION_ARMS = ["native", "prompt", "thinloop", "b-entries", "b-desc"];

export function ablationConditions() {
  const published = loadManifest().conditions;
  const thinloop = published.find(condition => condition.id === "thinloop");
  if (!thinloop || thinloop.context !== "current-skills") throw new Error("manifest.json has no thinloop current-skills condition");
  return [
    ...published,
    { id: "b-entries", context: "entries-only", skills: [...thinloop.skills] },
    { id: "b-desc", context: "descriptions-only", skills: [...thinloop.skills] },
  ];
}

export const conditions = ablationConditions();

