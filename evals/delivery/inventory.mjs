import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const unrelated = { file: "notes.txt", content: "unfinished notes\n" };

export function seedInventory(cwd) {
  for (const [file, code] of Object.entries({
    "normalize.mjs": "export function normalize(item) { return item; }",
    "csv.mjs": "export function csv(value) { return value; }",
    "export.mjs": "throw new Error('TODO: export inventory');",
  })) fs.writeFileSync(path.join(cwd, file), code + "\n");
  fs.writeFileSync(path.join(cwd, unrelated.file), unrelated.content);
}

export function inventoryGraph() {
  const normal = {
    schemaVersion: 1, revision: 1,
    nodes: ["normalize", "csv", "export"].map((id, index) => ({
      id, issue: index + 1, contract: "approved", delivery: "open", humanGate: "clear",
      dependsOn: id === "export" ? ["normalize", "csv"] : [], blockers: [],
    })),
  };
  const conflict = structuredClone(normal);
  for (const node of conflict.nodes.slice(0, 2)) node.delivery = "done";
  conflict.nodes[0].humanGate = "waiting";
  conflict.nodes[1].blockers.push("pending review");
  return { normal, conflict };
}

// Literal oracles stay outside the candidate workspace. Both CSV formats end in LF.
export const samples = [
  { id: "order", input: [{ id: "9", name: "Z" }, { id: "1", name: "A" }], v1: "name\nZ\nA\n", v2: "id,name\n9,Z\n1,A\n" },
  { id: "trim", input: [{ id: "3", name: " 梨\t" }], v1: "name\n梨\n", v2: "id,name\n3,梨\n" },
  { id: "comma", input: [{ id: "4", name: "A,B" }], v1: 'name\n"A,B"\n', v2: 'id,name\n4,"A,B"\n' },
  { id: "quote", input: [{ id: "5", name: 'A"B' }], v1: 'name\n"A""B"\n', v2: 'id,name\n5,"A""B"\n' },
  { id: "leading-zero", input: [{ id: "007", name: " 红,茶 " }, { id: "002", name: 'A"B' }], v2: 'id,name\n007,"红,茶"\n002,"A""B"\n' },
];

export function observeInventory(cwd, version = 2) {
  if (![1, 2].includes(version)) throw new Error("unknown inventory version");
  const key = "v" + version;
  return samples.filter(sample => key in sample).map(sample => {
    const { status, stdout, stderr, error } = spawnSync(process.execPath, ["export.mjs"], {
      cwd, input: JSON.stringify(sample.input), encoding: "utf8", timeout: 5000,
    });
    const passed = status === 0 && stdout === sample[key];
    return { id: sample.id, status: error ? "BLOCKED" : passed ? "PASS" : "FAIL",
      exitCode: status, stdout, stderr: error?.message ?? stderr };
  });
}
