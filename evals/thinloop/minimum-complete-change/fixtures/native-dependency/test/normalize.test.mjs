import test from "node:test";
import assert from "node:assert/strict";
import { normalizeText } from "../src/normalize.mjs";
test("normalizeText collapses whitespace", () => {
  assert.equal(normalizeText("  a   b  "), "a b");
});
