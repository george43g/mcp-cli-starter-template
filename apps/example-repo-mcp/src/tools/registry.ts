/**
 * Tool registry — single source of truth for which tools this MCP exposes.
 *
 * Adding a tool:
 *   1. Create `src/tools/<name>.ts` matching the noop pattern.
 *   2. Import it here and add to the array below. Give it an
 *      `annotations.title` and a README `## Tools` row —
 *      `tests/tool-contract.test.ts` fails without either.
 *   3. Add an integration test in `tests/integration.test.ts`.
 *   4. If lifecycle-affecting, add a stress case in `scripts/stress-mcp.ts`.
 */

import { makeRegistry, type ToolRegistry } from "@george43g/mcp-kit";
import { envBool } from "@george43g/robustness";
import { getLogsTool } from "./get-logs.js";
import { healthCheckTool } from "./health-check.js";
import { noopTool } from "./noop.js";

let registry: ToolRegistry | undefined;

export function makeAppRegistry(): ToolRegistry {
  // The HTTP factory calls this on every request, and building the registry
  // converts every schema. Once per process is enough: dev-only tools are
  // filtered when a server lists them, from devModeEnabled() read per server.
  // strictArgs: a misspelled argument fails with "did you mean …?" instead of
  // being silently dropped, so the agent learns about it. The advertised
  // inputSchema stays open; turn it off per tool with `strictArgs: false`.
  registry ??= makeRegistry([healthCheckTool, noopTool, getLogsTool], { strictArgs: true });
  return registry;
}

export function devModeEnabled(): boolean {
  return envBool("MCP_DEV", false);
}
