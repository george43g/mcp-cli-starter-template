/**
 * Name the log folder and the log variables after this tool.
 *
 * A module, imported first by cli.ts, because the logger fixes its file path at
 * the first write: a call made any later can lose to something that has already
 * logged, and the logs then land in a folder shared with other tools.
 */

import { setLogEnvPrefix, setLogFilePrefix } from "@george43g/robustness";
import { CLI_NAME } from "./meta.js";

setLogFilePrefix(CLI_NAME);
setLogEnvPrefix("EXAMPLE_CLI");
