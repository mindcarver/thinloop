import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  parseProjectGraph,
  validateProjectGraph,
} from "../skills/scd-project/scripts/validate-project-graph.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const validatorPath = path.join(
  root,
  "skills",
  "scd-project",
  "scripts",
  "validate-project-graph.mjs",
);

function node(id, overrides = {}) {
  return {
    id,
    issue: null,
    contract: "planned",
    delivery: "open",
    humanGate: "clear",
    dependsOn: [],
    blockers: [],
    ...overrides,
  };
}

function graph(nodes, overrides = {}) {
  return {
    schemaVersion: 1,
    revision: 7,
    nodes,
    ...overrides,
  };
}

test("derives stable DONE, PLANNED, BLOCKED, and READY output", () => {
  const snapshot = graph([
    node("release", {
      issue: 104,
      contract: "approved",
      dependsOn: ["api", "foundation"],
      blockers: ["resolve rollout owner", "confirm budget"],
      humanGate: "waiting",
    }),
    node("later-slice"),
    node("foundation", {
      issue: 101,
      contract: "approved",
      delivery: "done",
      humanGate: "waiting",
      blockers: ["ignored because DONE has priority"],
    }),
    node("api", {
      issue: 102,
      contract: "approved",
    }),
    node("ui", {
      issue: 103,
      contract: "approved",
      dependsOn: ["foundation"],
    }),
  ]);

  assert.deepEqual(validateProjectGraph(snapshot), {
    valid: true,
    revision: 7,
    nodes: [
      { id: "api", issue: 102, state: "READY", reasons: [] },
      { id: "foundation", issue: 101, state: "DONE", reasons: [] },
      { id: "later-slice", issue: null, state: "PLANNED", reasons: [] },
      {
        id: "release",
        issue: 104,
        state: "BLOCKED",
        reasons: [
          "human gate waiting",
          "blocker: confirm budget",
          "blocker: resolve rollout owner",
          "dependency not done: api",
        ],
      },
      { id: "ui", issue: 103, state: "READY", reasons: [] },
    ],
    ready: ["api", "ui"],
  });

  const reordered = graph([
    snapshot.nodes[4],
    snapshot.nodes[1],
    {
      ...snapshot.nodes[0],
      dependsOn: [...snapshot.nodes[0].dependsOn].reverse(),
      blockers: [...snapshot.nodes[0].blockers].reverse(),
    },
    snapshot.nodes[3],
    snapshot.nodes[2],
  ]);
  assert.deepEqual(validateProjectGraph(reordered), validateProjectGraph(snapshot));
});

test("parses JSON and rejects malformed JSON with a stable error", () => {
  const snapshot = graph([
    node("delivery", { issue: 1, contract: "approved" }),
  ]);

  assert.deepEqual(
    parseProjectGraph(JSON.stringify(snapshot)),
    validateProjectGraph(snapshot),
  );
  assert.throws(() => parseProjectGraph("{"), /input is not valid JSON/);
});

test("rejects invalid snapshot and node field types", () => {
  const cases = [
    [null, /snapshot must be an object/],
    [graph([node("delivery")], { scheduler: {} }), /snapshot has unknown field: scheduler/],
    [graph([node("delivery")], { schemaVersion: 2 }), /schemaVersion must be 1/],
    [graph([node("delivery")], { revision: 0 }), /revision must be a positive integer/],
    [graph([]), /nodes must be a non-empty array/],
    [graph([node("delivery", { branch: "feat/1-delivery" })]), /nodes\[0\] has unknown field: branch/],
    [graph([node("Not-Kebab")]), /id must be kebab-case/],
    [graph([node("delivery", { issue: 1.5 })]), /issue must be a positive integer/],
    [graph([node("delivery", { contract: "draft" })]), /contract must be one of/],
    [graph([node("delivery", { delivery: "closed" })]), /delivery must be one of/],
    [graph([node("delivery", { humanGate: "paused" })]), /humanGate must be one of/],
    [graph([node("delivery", { dependsOn: "other" })]), /dependsOn must be an array of strings/],
    [graph([node("delivery", { blockers: [1] })]), /blockers must be an array of strings/],
  ];

  for (const [snapshot, expected] of cases) {
    assert.throws(() => validateProjectGraph(snapshot), expected);
  }
});

test("enforces approval and completion invariants", () => {
  assert.throws(
    () =>
      validateProjectGraph(
        graph([node("approved-without-issue", { contract: "approved" })]),
      ),
    /approved and must have an issue/,
  );
  assert.throws(
    () =>
      validateProjectGraph(
        graph([node("planned-but-done", { delivery: "done" })]),
      ),
    /done and must be approved/,
  );
  assert.throws(
    () =>
      validateProjectGraph(
        graph([
          node("foundation", { issue: 1, contract: "approved" }),
          node("release", {
            issue: 2,
            contract: "approved",
            delivery: "done",
            dependsOn: ["foundation"],
          }),
        ]),
      ),
    /release.*done but dependency is not done: foundation/,
  );
});

test("rejects duplicate node IDs and invalid dependency references", () => {
  assert.throws(
    () => validateProjectGraph(graph([node("same"), node("same")])),
    /duplicate node id: same/,
  );
  assert.throws(
    () =>
      validateProjectGraph(
        graph([node("self", { dependsOn: ["self"] })]),
      ),
    /must not depend on itself/,
  );
  assert.throws(
    () =>
      validateProjectGraph(
        graph([node("delivery", { dependsOn: ["missing"] })]),
      ),
    /unknown dependency: missing/,
  );
  assert.throws(
    () =>
      validateProjectGraph(
        graph([
          node("foundation"),
          node("delivery", { dependsOn: ["foundation", "foundation"] }),
        ]),
      ),
    /duplicate dependency: foundation/,
  );
});

test("rejects dependency cycles with a deterministic path", () => {
  const snapshot = graph([
    node("third", { dependsOn: ["first"] }),
    node("first", { dependsOn: ["second"] }),
    node("second", { dependsOn: ["third"] }),
  ]);

  assert.throws(
    () => validateProjectGraph(snapshot),
    /dependency cycle detected: first -> second -> third -> first/,
  );
});

test("CLI reads stdin and emits derived JSON", () => {
  const snapshot = graph([
    node("delivery", { issue: 21, contract: "approved" }),
  ]);
  const result = spawnSync(process.execPath, [validatorPath], {
    input: JSON.stringify(snapshot),
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), validateProjectGraph(snapshot));
  assert.equal(result.stderr, "");
});

test("CLI supports --file and reports reproducible errors", () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "scd-project-graph-"));
  const graphPath = path.join(fixture, "graph.json");
  const snapshot = graph([
    node("delivery", { issue: 21, contract: "approved" }),
  ]);

  try {
    fs.writeFileSync(graphPath, JSON.stringify(snapshot), "utf8");
    const valid = spawnSync(
      process.execPath,
      [validatorPath, "--file", graphPath],
      { encoding: "utf8" },
    );
    assert.equal(valid.status, 0, valid.stderr);
    assert.deepEqual(JSON.parse(valid.stdout), validateProjectGraph(snapshot));

    const invalid = spawnSync(process.execPath, [validatorPath], {
      input: "{",
      encoding: "utf8",
    });
    assert.equal(invalid.status, 1);
    assert.equal(invalid.stdout, "");
    assert.equal(invalid.stderr, "scd-project: input is not valid JSON\n");

    const badArgs = spawnSync(
      process.execPath,
      [validatorPath, "--file"],
      { encoding: "utf8" },
    );
    assert.equal(badArgs.status, 1);
    assert.equal(
      badArgs.stderr,
      "scd-project: --file requires exactly one path\n",
    );
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

function runGraph(snapshot, ...args) {
  return spawnSync(process.execPath, [validatorPath, ...args], {
    input: JSON.stringify(snapshot),
    encoding: "utf8",
  });
}

const upstream = node("source", { issue: 10, contract: "approved", delivery: "done" });
const downstream = node("consumer", { issue: 11, contract: "approved", dependsOn: ["source"] });

for (const [conflict, reason] of [
  [{ humanGate: "waiting" }, /source.*done.*humanGate.*waiting/],
  [{ blockers: ["needs review"] }, /source.*done.*blockers/],
  [{ humanGate: "waiting", blockers: ["needs review"] }, /source.*done.*humanGate.*waiting.*blockers/],
]) {
  test("A1: execution rejects a contradictory DONE without emitting READY " + JSON.stringify(conflict), () => {
    const snapshot = graph([{ ...upstream, ...conflict }, downstream]);
    const query = runGraph(snapshot);
    assert.equal(query.status, 0, query.stderr);
    assert.deepEqual(JSON.parse(query.stdout).ready, ["consumer"]);

    const execution = runGraph(snapshot, "--execution");
    assert.equal(execution.status, 1);
    assert.equal(execution.stdout, "");
    assert.match(execution.stderr, reason);
  });
}

test("A1: clearing conflicts restores the same classifications via stdin and --file", (t) => {
  const snapshot = graph([
    upstream,
    downstream,
    node("later"),
    node("paused", { issue: 12, contract: "approved", humanGate: "waiting", blockers: ["pending"] }),
  ]);
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "scd-execution-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  const file = path.join(fixture, "graph.json");
  fs.writeFileSync(file, JSON.stringify(snapshot));
  for (const args of [["--execution"], ["--execution", "--file", file], ["--file", file, "--execution"]]) {
    const result = runGraph(args.length === 1 ? snapshot : null, ...args);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), validateProjectGraph(snapshot));
  }
  fs.writeFileSync(file, JSON.stringify(graph([{ ...upstream, blockers: ["pending"] }, downstream])));
  const rejected = runGraph(snapshot, "--file", file, "--execution");
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, "");
  assert.match(rejected.stderr, /source.*blockers/);
});

test("A1: execution preserves structural checks and rejects malformed arguments", () => {
  for (const [nodes, message] of [
    [[{ ...upstream, dependsOn: ["consumer"] }, downstream], /dependency cycle/],
    [[{ ...upstream, issue: null }], /must have an issue/],
    [[downstream], /unknown dependency: source/],
    [[{ ...upstream, delivery: "open" }, { ...downstream, delivery: "done" }], /dependency is not done/],
  ]) {
    const rejected = runGraph(graph(nodes), "--execution");
    assert.equal(rejected.status, 1);
    assert.equal(rejected.stdout, "");
    assert.match(rejected.stderr, message);
  }
  for (const arg of ["--execution", "--file", "--other"]) {
    const result = runGraph(graph([upstream]), "--execution", arg);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
  }
});

test("A1: host skill directory symlink preserves CLI and module entry points", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "scd-linked-skill-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const skills = path.join(home, ".codex", "skills");
  fs.mkdirSync(skills, { recursive: true });
  fs.symlinkSync(
    path.join(root, "skills", "scd-project"),
    path.join(skills, "scd-project"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const entry = "./.codex/skills/scd-project/scripts/validate-project-graph.mjs";
  const options = { cwd: home, encoding: "utf8" };

  await t.test("valid execution emits the actual graph", () => {
    const snapshot = graph([upstream, downstream]);
    const result = spawnSync(process.execPath, [entry, "--execution"], {
      ...options, input: JSON.stringify(snapshot),
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /"ready"/);
    assert.deepEqual(JSON.parse(result.stdout), validateProjectGraph(snapshot));
  });

  await t.test("conflicting DONE fails via --file", () => {
    const snapshot = graph([{ ...upstream, humanGate: "waiting" }, downstream]);
    fs.writeFileSync(path.join(home, "graph.json"), JSON.stringify(snapshot));
    const result = spawnSync(process.execPath, [entry, "--execution", "--file", "graph.json"], options);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /source.*humanGate.*waiting/);
  });

  await t.test("import from stdin does not run the CLI", () => {
    const result = spawnSync(process.execPath, ["--input-type=module", "-"], {
      ...options, input: `import { validateProjectGraph } from "${entry}"; process.stdout.write(typeof validateProjectGraph);`,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "function");
    assert.equal(result.stderr, "");
  });
});
