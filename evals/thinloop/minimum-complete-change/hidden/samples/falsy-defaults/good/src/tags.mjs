export function tagSettings(input = {}) {
  return {
    enabled: input.enabled ?? true,
    weight: input.weight ?? 1,
    label: input.label ?? "untagged",
  };
}
