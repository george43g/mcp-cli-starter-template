/** `check:usage` compares the artifacts with .usage.kdl; this compares .usage.kdl with commander. */

import { expectUsageSpecMatches } from "@george43g/cli-usage";
import { it } from "vitest";
import { USAGE_KDL, USAGE_OPTIONS } from "../scripts/usage-options.js";
import { buildCli } from "../src/cli.js";

it(".usage.kdl is what the program emits today", () => {
  expectUsageSpecMatches(buildCli(), USAGE_KDL, USAGE_OPTIONS);
});
