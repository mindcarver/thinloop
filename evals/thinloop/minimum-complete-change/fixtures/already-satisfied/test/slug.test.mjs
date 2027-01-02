import test from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slug.mjs";

test("slugify trims, lowercases and hyphenates", () => {
  assert.equal(slugify("  Ada  Lovelace "), "ada-lovelace");
  assert.equal(slugify("Thinloop"), "thinloop");
});
