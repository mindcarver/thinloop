import { checkAdherenceFixture } from "./runner/adherence.mjs";
import { scanCandidateLeaks } from "./runner/leak-check.mjs";
import { fixturesRoot, loadManifest, validateManifest } from "./runner/manifest.mjs";

const manifest = loadManifest();
const validation = validateManifest(manifest);
if (!validation.ok) {
  process.stderr.write(`${validation.errors.join("\n")}\n`);
  process.exitCode = 1;
} else {
  const leakScan = scanCandidateLeaks({ manifest, fixturesRoot });
  if (!leakScan.ok) {
    const details = leakScan.findings.map(
      ({ source, word, sample }) => `leak detected [${source}] word=${word} sample=${JSON.stringify(sample)}`,
    );
    process.stderr.write(`${details.join("\n")}\n`);
    process.exitCode = 1;
  } else {
    try {
      // Model-free self check of the offline adherence analyzer against its synthetic raw sample.
      const adherence = checkAdherenceFixture();
      process.stdout.write(`PASS Thinloop current definitions: ${validation.cases} cases, ${validation.conditions} conditions; adherence fixture ${adherence}; leak scan PASS\n`);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    }
  }
}
