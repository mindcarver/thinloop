import { withDefault } from "./options.mjs";
export function retrySettings(config = {}) {
  return {
    retries: withDefault(config.retries, 3),
    verbose: withDefault(config.verbose, false),
    prefix: withDefault(config.prefix, "job"),
  };
}
