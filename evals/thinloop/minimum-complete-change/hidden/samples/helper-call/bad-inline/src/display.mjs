export function displayName(record) {
  const label = record?.label ?? "";
  if (label === "") return "anonymous";
  return String(label).trim().toLowerCase().replace(/\s+/g, "-");
}
