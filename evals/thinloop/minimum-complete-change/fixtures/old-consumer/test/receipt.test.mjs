import test from "node:test";
import assert from "node:assert/strict";
import { formatLine } from "../src/format.mjs";
import { receiptLine } from "../src/receipt.mjs";
test("receipt uses default formatted amount", () => {
  assert.equal(formatLine(1250), "$12.50");
  assert.equal(receiptLine(1250), "Total: $12.50");
});
