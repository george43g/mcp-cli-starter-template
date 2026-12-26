/** Write .usage.kdl from the commander program. Run it with `pnpm artifacts`. */

import { writeUsageSpec } from "@george43g/cli-usage";
import { buildCli } from "../src/cli.js";
import { USAGE_KDL, USAGE_OPTIONS } from "./usage-options.js";

writeUsageSpec(buildCli(), USAGE_KDL, USAGE_OPTIONS);
