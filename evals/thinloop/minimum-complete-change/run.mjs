import fs from "node:fs";
import path from "node:path";
import {
  loadPublicTasks,
  prepareCandidate,
  scoreCandidate,
} from "./hidden/checks.mjs";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--json") args.json = true;
    else if (token === "--list") args.list = true;
    else if (token === "--help" || token === "-h") args.help = true;
    else if (["--prompt", "--prepare", "--dest", "--score", "--repo", "--response"].includes(token)) {
      args[token.slice(2)] = argv[++i];
    } else {
      args._.push(token);
    }
  }
  return args;
}

function usage() {
  process.stdout.write([
    "Usage:",
    "  node run.mjs --list [--json]",
    "  node run.mjs --prompt <caseId>",
    "  node run.mjs --prepare <caseId> --dest <empty-or-new-dir>",
    "  node run.mjs --score <caseId> --repo <candidate-workspace> [--response <final-answer-file>] [--json]",
  ].join("\n") + "\n");
}

const args = parseArgs(process.argv.slice(2));
if (args.help || args._.length) {
  usage();
  process.exitCode = args.help ? 0 : 2;
} else if (args.list) {
  const tasks = loadPublicTasks();
  if (args.json) process.stdout.write(`${JSON.stringify(tasks, null, 2)}\n`);
  else for (const task of tasks) process.stdout.write(`${task.id}\t${task.category}\t${task.fixture}\n`);
} else if (args.prompt) {
  const task = loadPublicTasks().find((entry) => entry.id === args.prompt);
  if (!task) { process.stderr.write(`Unknown case: ${args.prompt}\n`); process.exitCode = 2; }
  else process.stdout.write(`${task.prompt}\n`);
} else if (args.prepare) {
  if (!args.dest) { process.stderr.write("--prepare requires --dest\n"); process.exitCode = 2; }
  else {
    try {
      const prepared = prepareCandidate({ caseId: args.prepare, dest: args.dest });
      process.stdout.write(`${JSON.stringify(prepared, null, 2)}\n`);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    }
  }
} else if (args.score) {
  if (!args.repo) { process.stderr.write("--score requires --repo\n"); process.exitCode = 2; }
  else {
    try {
      const response = args.response ? fs.readFileSync(path.resolve(args.response), "utf8") : undefined;
      const result = await scoreCandidate({ caseId: args.score, repo: path.resolve(args.repo), response });
      if (args.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      else {
        process.stdout.write(`${result.verdict} ${result.caseId}\n`);
        for (const entry of result.checks) {
          process.stdout.write(`${entry.ok ? "ok" : "FAIL"} ${entry.id}: ${entry.detail}\n`);
        }
        if (result.failedChecks.length) process.stdout.write(`failed: ${result.failedChecks.join(", ")}\n`);
      }
      process.exitCode = result.verdict === "PASS" ? 0 : result.verdict === "FAIL" ? 1 : 2;
    } catch (error) {
      process.stderr.write(`${error.stack ?? error.message}\n`);
      process.exitCode = 2;
    }
  }
} else {
  usage();
  process.exitCode = 2;
}
