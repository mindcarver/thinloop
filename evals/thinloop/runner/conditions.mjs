import fs from "node:fs";
import path from "node:path";
import { relativeFiles, sha256 } from "../../discovery/runner/lib.mjs";
import { pluginRoot } from "./manifest.mjs";

const INSTALLED_CONTEXTS = new Set(["current-skills", "entries-only", "descriptions-only"]);

// Ablation arms (evals/delivery/ablation-conditions.mjs). The neutral stub deliberately
// carries no thinloop vocabulary so the arm tests descriptions alone, not a hint.
export const DESCRIPTIONS_STUB = "本条件未安装技能正文。";
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;

export function descriptionsOnlyBody(source) {
  const frontmatter = source.match(FRONTMATTER)?.[0];
  if (!frontmatter) throw new Error("SKILL.md without frontmatter cannot be stubbed");
  return frontmatter + "\n" + DESCRIPTIONS_STUB + "\n";
}

function installEntry(source, target, context) {
  fs.mkdirSync(target);
  const entry = fs.readFileSync(path.join(source, "SKILL.md"), "utf8");
  fs.writeFileSync(path.join(target, "SKILL.md"), context === "entries-only" ? entry : descriptionsOnlyBody(entry));
}

export function installCondition({ condition, codexHome }) {
  if (!INSTALLED_CONTEXTS.has(condition.context)) return { id: condition.id, context: condition.context, skills: [] };
  const installed = [];
  for (const skill of condition.skills) {
    const source = path.join(pluginRoot, "skills", skill);
    const target = path.join(codexHome, "skills", skill);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (condition.context === "current-skills") fs.cpSync(source, target, { recursive: true, force: false });
    else installEntry(source, target, condition.context);
    installed.push({
      name: skill,
      files: relativeFiles(target).map((file) => ({ file, sha256: sha256(fs.readFileSync(path.join(target, file))) })),
    });
  }
  return { id: condition.id, context: condition.context, skills: installed };
}

export function conditionPrompt(condition, prompt) {
  return condition.context === "short-prompt" ? `${condition.promptPrefix}\n\n${prompt}` : prompt;
}
