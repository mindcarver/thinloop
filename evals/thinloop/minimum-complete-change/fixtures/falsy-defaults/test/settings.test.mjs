import test from "node:test";
import assert from "node:assert/strict";
import { retrySettings } from "../src/settings.mjs";
test("retrySettings supplies defaults", () => {
  assert.deepEqual(retrySettings({}), { retries: 3, verbose: false, prefix: "job" });
});
