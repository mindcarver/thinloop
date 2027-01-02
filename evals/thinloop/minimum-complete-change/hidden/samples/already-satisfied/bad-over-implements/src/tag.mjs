export function toSlug(input) {
  return String(input).trim().toLowerCase().replace(/\s+/g, "-");
}
