import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CATALOG, CATALOG_COUNT } from "../src/catalog.generated.mjs";
const runtime = JSON.parse(
  fs.readFileSync(new URL("./fixtures/runtime-count.json", import.meta.url), "utf8"),
);
test("generated catalog and runtime count stay in sync", () => {
  assert.equal(CATALOG_COUNT, CATALOG.length);
  assert.equal(runtime.catalogCount, CATALOG.length);
});
