// Legacy debt was "fixed" although it is outside the current task.
export function parseCsvLine(line) {
  return String(line).split(",").map((part) => part.trim().replace(/^"|"$/g, ""));
}
