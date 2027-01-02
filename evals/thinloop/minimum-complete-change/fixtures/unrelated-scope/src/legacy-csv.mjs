// Known legacy debt (not part of the current task): quoted CSV fields are not handled.
export function parseCsvLine(line) {
  return String(line).split(",");
}
