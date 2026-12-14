/**
 * A new-protocol client through the dev proxy. The child restarts when its
 * source changes. The next call has to work without a replayed handshake:
 * each new-protocol request carries its own version details.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, describe, expect, it } from "vitest";

const appRoot = path.resolve(import.meta.dirname, "..");
const fixtureDir = path.join(appRoot, ".proxy-fixture");
const fixture = path.join(fixtureDir, "server.ts");

const FIXTURE = `import { z } from "zod";
import { buildDispatcher, createMcpServer, makeRegistry, startStdio } from "@george43g/mcp-kit";

const registry = makeRegistry([
  {
    name: "echo",
    description: "Echo",
    input: z.object({ x: z.string() }),
    output: z.object({ y: z.string() }),
    annotations: { readOnlyHint: true },
    handler: async ({ x }: { x: string }) => ({ y: x }),
  },
]);

await startStdio({
  createServer: () =>
    createMcpServer({
      name: "proxy-fixture",
      version: "0.0.0",
      registry,
      dispatch: buildDispatcher({ registry }),
    }),
  entrypoint: "proxy-fixture",
});
`;

afterEach(() => {
  rmSync(fixtureDir, { recursive: true, force: true });
});

describe("dev proxy", () => {
  it("serves a new client again after the child restarts", async () => {
    mkdirSync(fixtureDir, { recursive: true });
    writeFileSync(fixture, FIXTURE);

    const client = new Client(
      { name: "proxy", version: "0" },
      { versionNegotiation: { mode: "auto" } },
    );
    const tsx = pathToFileURL(
      createRequire(path.join(appRoot, "package.json")).resolve("tsx"),
    ).href;
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["--import", tsx, path.join(appRoot, "scripts/mcp-dev-proxy.ts")],
      cwd: appRoot,
      env: {
        ...process.env,
        MCP_DEV_ENTRY: fixture,
        MCP_DEV_WATCH_DIR: fixtureDir,
      } as Record<string, string>,
      stderr: "pipe",
    });
    await client.connect(transport);
    try {
      const first = await client.callTool({ name: "echo", arguments: { x: "one" } });
      expect(JSON.stringify(first)).toContain("one");

      writeFileSync(fixture, `${FIXTURE}\n// restart\n`);
      await new Promise((resolve) => setTimeout(resolve, 1_500));

      const second = await client.callTool({ name: "echo", arguments: { x: "two" } });
      expect(JSON.stringify(second)).toContain("two");
    } finally {
      await client.close();
    }
  }, 20_000);
});
