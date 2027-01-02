import { validateAll } from "./hidden/checks.mjs";

const result = await validateAll();
if (!result.ok) {
  process.stderr.write(`${result.errors.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS minimum-complete-change offline self-check: ${result.tasks} tasks, ${result.samples} good/bad samples\n`);
}
