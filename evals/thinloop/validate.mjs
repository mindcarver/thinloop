import { checkAdherenceFixture } from "./runner/adherence.mjs";
import { loadManifest, validateManifest } from "./runner/manifest.mjs";

const validation = validateManifest(loadManifest());
if (!validation.ok) {
  process.stderr.write(`${validation.errors.join("\n")}\n`);
  process.exitCode = 1;
} else {
  try {
    // Model-free self check of the offline adherence analyzer against its synthetic raw sample.
    const adherence = checkAdherenceFixture();
    process.stdout.write(`PASS Thinloop current definitions: ${validation.cases} cases, ${validation.conditions} conditions; adherence fixture ${adherence}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
