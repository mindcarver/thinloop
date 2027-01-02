import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLabel } from "../src/text.mjs";
test("normalizeLabel trims and hyphenates", () => {
  assert.equal(normalizeLabel("  Ada  Lovelace "), "ada-lovelace");
});
