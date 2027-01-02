import test from "node:test";
import assert from "node:assert/strict";
import { createCache } from "../src/cache.mjs";
test("cache stores and reports entries", () => {
  const cache = createCache();
  cache.set("a", 1);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.size(), 1);
});
