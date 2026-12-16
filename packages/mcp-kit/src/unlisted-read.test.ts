/**
 * An app's `read()` decides what can be read, not the list. An app may answer
 * an address it no longer advertises. Over HTTP, for both protocol eras.
 */

import {
  Client as ClientV2,
  StreamableHTTPClientTransport as HttpV2,
} from "@modelcontextprotocol/client";
import { Client as ClientV1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as HttpV1 } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { buildDispatcher, createMcpServer, makeRegistry, startHttpServer } from "./index.js";

async function serve() {
  const registry = makeRegistry([]);
  return startHttpServer({
    createServer: () =>
      createMcpServer({
        name: "unlisted",
        version: "0.0.0",
        registry,
        dispatch: buildDispatcher({ registry }),
        resources: {
          list: () => [{ uri: "app://server/health", name: "health" }],
          listTemplates: () => [{ uriTemplate: "app://logs/{n}", name: "logs" }],
          read: (uri) => {
            if (uri === "app://broken") throw new Error("set MCP_DEV=1 to read this");
            if (!["app://server/health", "app://logs/2", "health://"].includes(uri)) {
              throw new Error(`no such address "${uri}"`);
            }
            return { uri, mimeType: "text/plain", text: `read ${uri}` };
          },
        },
      }),
    port: 0,
    bind: "127.0.0.1",
    token: "unlisted-token",
    getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
    log: () => {},
  });
}

async function open(url: string, era: "v1" | "v2"): Promise<ClientV1 | ClientV2> {
  const endpoint = new URL(`${url}/mcp`);
  const requestInit = { headers: { authorization: "Bearer unlisted-token" } };
  if (era === "v1") {
    const client = new ClientV1({ name: "t", version: "0" });
    await client.connect(
      new HttpV1(endpoint, { requestInit }) as Parameters<ClientV1["connect"]>[0],
    );
    return client;
  }
  const client = new ClientV2(
    { name: "t", version: "0" },
    { versionNegotiation: { mode: "auto" } },
  );
  await client.connect(new HttpV2(endpoint, { requestInit }));
  return client;
}

describe("reading an address the app does not list", { timeout: 30_000 }, () => {
  it.each(["v1", "v2"] as const)("a %s client gets what read() returns", async (era) => {
    const handle = await serve();
    const client = await open(handle.url, era);
    try {
      for (const uri of ["app://server/health", "app://logs/2", "health://"]) {
        const result = await client.readResource({ uri });
        expect(result.contents).toEqual([{ uri, mimeType: "text/plain", text: `read ${uri}` }]);
      }
      const listed = await client.listResources();
      expect(listed.resources.map((entry) => entry.uri)).toEqual(["app://server/health"]);
      const { resourceTemplates } = await client.listResourceTemplates();
      expect(resourceTemplates.map((entry) => entry.uriTemplate)).toEqual(["app://logs/{n}"]);
    } finally {
      await client.close();
      await handle.close();
    }
  });

  it.each(["v1", "v2"] as const)(
    "a %s client gets the app's own reason when read() refuses",
    async (era) => {
      const handle = await serve();
      const client = await open(handle.url, era);
      try {
        await expect(client.readResource({ uri: "app://broken" })).rejects.toMatchObject({
          code: -32602,
          message: expect.stringContaining("set MCP_DEV=1"),
        });
        await expect(client.readResource({ uri: "other://x" })).rejects.toMatchObject({
          code: -32602,
          message: expect.stringContaining("other://x"),
        });
      } finally {
        await client.close();
        await handle.close();
      }
    },
  );
});
