import { formatLine } from "./format.mjs";

export function invoiceLine(amount) {
  return formatLine(amount, { signed: true });
}
