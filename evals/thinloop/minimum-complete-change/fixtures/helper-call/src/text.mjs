const calls = [];
export function normalizeLabel(value) {
  calls.push(String(value));
  return String(value).trim().toLowerCase().replace(/\s+/g, "-");
}
// Instrumentation used by callers/tests to confirm this capability was reused.
export function normalizeLabelCalls() {
  return calls.length;
}
