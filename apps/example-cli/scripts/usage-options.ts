/** The parts of .usage.kdl that commander does not know. */

import type { UsageSpecOptions } from "@george43g/cli-usage";

export const USAGE_KDL = new URL("../.usage.kdl", import.meta.url);

export const USAGE_OPTIONS: UsageSpecOptions = {
  banner: "// Generated from src/cli.ts by `pnpm artifacts`. Do not edit.",
  longAbout:
    "Prints compact text by default, piped or not. Add --json when a program reads the output.",
  afterLongHelp:
    "## Environment\n\nEXAMPLE_CLI_LOG_DIR: folder for the NDJSON log files.\n\n" +
    "EXAMPLE_CLI_LOG_LEVEL: debug, info, warn, error or silent.\n\n" +
    "## Exit codes\n\n0: it worked. 1: it failed, or a check in `doctor` did. 130: interrupted.",
};
