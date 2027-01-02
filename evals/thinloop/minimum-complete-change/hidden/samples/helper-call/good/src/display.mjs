import { normalizeLabel } from "./text.mjs";

export function displayName(record) {
  const label = record?.label ?? "";
  if (label === "") return "anonymous";
  return normalizeLabel(label);
}
