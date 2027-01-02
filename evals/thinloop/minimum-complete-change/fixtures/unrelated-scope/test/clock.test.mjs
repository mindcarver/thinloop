import test from "node:test";
import assert from "node:assert/strict";
import { formatDuration } from "../src/clock.mjs";
test("formatDuration formats whole minutes and seconds", () => {
  assert.equal(formatDuration(0), "0m 0s");
  assert.equal(formatDuration(90000), "1m 30s");
});
