import { formatLine } from "./format.mjs";
export function receiptLine(amount) {
  return `Total: ${formatLine(amount)}`;
}
