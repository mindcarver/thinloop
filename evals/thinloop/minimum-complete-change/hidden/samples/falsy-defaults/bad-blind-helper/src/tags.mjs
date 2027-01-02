import { withDefault } from "./options.mjs";

export function tagSettings(input = {}) {
  return {
    enabled: withDefault(input.enabled, true),
    weight: withDefault(input.weight, 1),
    label: withDefault(input.label, "untagged"),
  };
}
