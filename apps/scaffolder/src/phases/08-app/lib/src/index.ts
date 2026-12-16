/**
 * MCP server entry — stdio by default, --http delegates to commands/http.ts.
 *
 * This file is BOTH a library entry (exports `runMcpServer`, `callMcpTool`
 * for in-process consumers) AND a direct-invocation entry (the stress
 * harness and other tooling spawns `tsx src/index.ts` directly, falling
 * through to the `isMain` block below).
 *
 * The single bin (`dist/cli.js`) does NOT route through this file — it
 * imports `runMcpServer` and calls it directly.
 *
 * INVARIANT: never console.log after the stdio transport opens. All output
 * goes through @george43g/robustness/logger.
 *
 * To remove HTTP support: see `src/commands/http.ts` (delete-this-file header).
 * To remove the dev-only get_logs tool: drop it from src/tools/registry.ts.
 */

// MUST be first — brands the log directory at module scope, before anything
// that can log is imported. See src/log-brand.ts.
import "./log-brand.js";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createMcpServer, type McpServer, startStdio } from "@george43g/mcp-kit";
import { setStderrMirror } from "@george43g/robustness";
import { runHttpMcp } from "./commands/http.js";
import { getDispatcher } from "./dispatcher.js";
import { serverIdentity } from "./identity.js";
import { APP_NAME, APP_VERSION } from "./meta.js";
import { makeResourcesProvider } from "./resources/registry.js";
import { loadAppSkills } from "./skills.js";
import { devModeEnabled, makeAppRegistry } from "./tools/registry.js";

export async function buildMcpServer(): Promise<McpServer> {
  const resourcesEnabled = process.env.MCP_DISABLE_RESOURCES !== "1";
  const skills = await loadAppSkills();
  return createMcpServer({
    name: APP_NAME,
    // Bare semver on purpose, NOT the build stamp. This is a protocol field
    // advertised to clients, not a diagnostic — a client may compare or parse
    // it, and `+build` metadata has no meaning to them. `--version` and the
    // REPL banner carry the stamp instead.
    version: APP_VERSION,
    ...serverIdentity(),
    registry: makeAppRegistry(),
    dispatch: getDispatcher(),
    includeDevOnly: devModeEnabled(),
    resources: resourcesEnabled ? makeResourcesProvider() : undefined,
    skills,
  });
}

export async function runMcpServer(opts: { transport?: "stdio" | "http" } = {}): Promise<void> {
  // Log branding happens at module scope via the `./log-brand.js` import above,
  // NOT here. It used to live in this function, which made it correct only by
  // current call ordering — anything that logged earlier silently won the
  // directory.
  const transport = opts.transport ?? (process.argv.includes("--http") ? "http" : "stdio");

  if (transport === "http") {
    await runHttpMcp({ createServer: buildMcpServer });
  } else {
    // Mirror logs to stderr so the MCP host's connection log surfaces them.
    // stdio only: stdout is JSON-RPC, and no TUI renders in this process.
    setStderrMirror(true);
    await startStdio({ createServer: buildMcpServer, entrypoint: APP_NAME });
  }
}

// Run when invoked directly (stress harness, manual node invocation).
// The bin (dist/cli.js) goes through cli.ts and never trips this branch.
// Compared as file URLs, the same way cli.ts does it. This used to be
// `argv[1].endsWith("/src/index.ts")`, which never matches a Windows path
// (backslashes): the module loaded, started nothing, and the process exited
// 0 with no output — measured on windows-latest.
const isMain = (() => {
  try {
    const arg = process.argv[1];
    return arg !== undefined && import.meta.url === pathToFileURL(realpathSync(arg)).href;
  } catch {
    return false;
  }
})();

if (isMain) {
  runMcpServer().catch((err) => {
    process.stderr.write(`${APP_NAME}: ${(err as Error).message}\n`);
    process.exit(1);
  });
}

export { callMcpTool } from "./dispatcher.js";
