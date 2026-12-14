/**
 * An app draws a server's name, logo and resource browser from fields the
 * server sends. These tests are the wire, over HTTP, for both protocol eras.
 */

import {
  Client as ClientV2,
  StreamableHTTPClientTransport as HttpV2,
} from "@modelcontextprotocol/client";
import { Client as ClientV1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as HttpV1 } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildDispatcher, createMcpServer, makeRegistry, startHttpServer } from "./index.js";

const logo = {
  src: "https://example.com/logo.png",
  mimeType: "image/png",
  sizes: ["64x64"],
  theme: "light" as const,
};
const itemIcon = { src: "https://example.com/item.png", mimeType: "image/png" };
const notes = {
  audience: ["user" as const],
  priority: 0.4,
  lastModified: "2026-12-15T06:00:00+11:00",
};

interface Snapshot {
  version: Record<string, unknown> | undefined;
  tools: Record<string, unknown>[];
  resources: Record<string, unknown>[];
  templates: Record<string, unknown>[];
}

async function serve(full: boolean, lastModified = notes.lastModified) {
  const registry = makeRegistry([
    {
      name: "echo",
      description: "Echo",
      input: z.object({ x: z.string() }),
      output: z.object({ y: z.string() }),
      annotations: full
        ? { title: "Echo tool", readOnlyHint: true, destructiveHint: false }
        : { readOnlyHint: true },
      handler: async ({ x }: { x: string }) => ({ y: x }),
    },
  ]);
  return startHttpServer({
    createServer: () =>
      createMcpServer({
        name: full ? "example" : "plain",
        version: "0.0.0",
        ...(full
          ? {
              title: "Example",
              description: "A demo server",
              websiteUrl: "https://example.com",
              icons: [logo],
            }
          : {}),
        registry,
        dispatch: buildDispatcher({ registry }),
        resources: {
          list: () =>
            full
              ? [
                  {
                    uri: "health://status",
                    name: "status",
                    title: "Health",
                    description: "Status",
                    mimeType: "text/plain",
                    size: 4,
                    icons: [logo],
                    annotations: { ...notes, lastModified },
                  },
                  {
                    uri: "item://bare",
                    name: "bare",
                    description: "Bare item",
                    mimeType: "text/plain",
                  },
                  {
                    uri: "item://own",
                    name: "own",
                    title: "Own title",
                    mimeType: "text/plain",
                    size: 9,
                  },
                ]
              : [{ uri: "health://status", name: "status", mimeType: "text/plain" }],
          listTemplates: () =>
            full
              ? [
                  {
                    uriTemplate: "item://{id}",
                    name: "item",
                    title: "From the template",
                    description: "A live item",
                    mimeType: "text/plain",
                    icons: [itemIcon],
                    annotations: notes,
                  },
                ]
              : [],
          read: async (uri: string) => ({ uri, mimeType: "text/plain", text: uri }),
        },
      }),
    port: 0,
    bind: "127.0.0.1",
    token: "identity-token",
    getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
    log: () => {},
  });
}

function data<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

async function open(
  url: string,
  era: "v1" | "v2",
): Promise<{ snap: () => Promise<Snapshot>; close: () => Promise<void> }> {
  const endpoint = new URL(`${url}/mcp`);
  const requestInit = { headers: { authorization: "Bearer identity-token" } };
  if (era === "v1") {
    const client = new ClientV1({ name: "identity", version: "0" });
    await client.connect(
      new HttpV1(endpoint, { requestInit }) as Parameters<ClientV1["connect"]>[0],
    );
    return {
      snap: async () => ({
        version: data(client.getServerVersion()) as Snapshot["version"],
        tools: data((await client.listTools()).tools) as Snapshot["tools"],
        resources: data((await client.listResources()).resources) as Snapshot["resources"],
        templates: data(
          (await client.listResourceTemplates()).resourceTemplates,
        ) as Snapshot["templates"],
      }),
      close: () => client.close(),
    };
  }
  const client = new ClientV2(
    { name: "identity", version: "0" },
    { versionNegotiation: { mode: "auto" } },
  );
  await client.connect(new HttpV2(endpoint, { requestInit }));
  return {
    snap: async () => ({
      version: data(client.getServerVersion()) as Snapshot["version"],
      tools: data((await client.listTools()).tools) as Snapshot["tools"],
      resources: data((await client.listResources()).resources) as Snapshot["resources"],
      templates: data(
        (await client.listResourceTemplates()).resourceTemplates,
      ) as Snapshot["templates"],
    }),
    close: () => client.close(),
  };
}

describe("identity fields over HTTP", { timeout: 30_000 }, () => {
  it.each(["v1", "v2"] as const)("a %s client sees every field", async (era) => {
    const handle = await serve(true);
    const client = await open(handle.url, era);
    try {
      const seen = await client.snap();
      expect(seen.version).toMatchObject({
        name: "example",
        version: "0.0.0",
        title: "Example",
        description: "A demo server",
        websiteUrl: "https://example.com",
        icons: [logo],
      });
      const tool = seen.tools.find((entry) => entry.name === "echo");
      expect(tool?.title).toBe("Echo tool");
      expect(tool?.annotations).toMatchObject({ title: "Echo tool" });

      const health = seen.resources.find((entry) => entry.uri === "health://status");
      expect(health).toMatchObject({
        title: "Health",
        description: "Status",
        mimeType: "text/plain",
        size: 4,
        icons: [logo],
        annotations: notes,
      });

      // The entry omits title and icons, so the template's remain.
      const bare = seen.resources.find((entry) => entry.uri === "item://bare");
      expect(bare?.title).toBe("From the template");
      expect(bare?.description).toBe("Bare item");
      expect(bare?.icons).toEqual([itemIcon]);
      expect(bare?.annotations).toEqual(notes);
      expect(bare).not.toHaveProperty("size");

      // The entry's own title and size win.
      const own = seen.resources.find((entry) => entry.uri === "item://own");
      expect(own?.title).toBe("Own title");
      expect(own?.size).toBe(9);
      expect(own?.description).toBe("A live item");
      expect(own?.icons).toEqual([itemIcon]);

      const template = seen.templates.find((entry) => entry.uriTemplate === "item://{id}");
      expect(template).toMatchObject({
        title: "From the template",
        description: "A live item",
        mimeType: "text/plain",
        icons: [itemIcon],
        annotations: notes,
      });
      expect(template).not.toHaveProperty("size");
    } finally {
      await client.close();
      await handle.close();
    }
  });

  it.each(["v1", "v2"] as const)(
    "a %s client still lists everything when one entry has a bad date",
    async (era) => {
      const handle = await serve(true, "yesterday");
      const client = await open(handle.url, era);
      try {
        const { resources } = await client.snap();
        expect(resources).toHaveLength(3);
        const health = resources.find((entry) => entry.uri === "health://status");
        expect(health?.annotations).toEqual({ audience: ["user"], priority: 0.4 });
      } finally {
        await client.close();
        await handle.close();
      }
    },
  );

  it.each(["v1", "v2"] as const)(
    "a %s client sees today's keys when none of the new fields are set",
    async (era) => {
      const handle = await serve(false);
      const client = await open(handle.url, era);
      try {
        const seen = await client.snap();
        expect(seen.version).toEqual({ name: "plain", version: "0.0.0" });
        const tool = seen.tools.find((entry) => entry.name === "echo");
        expect(tool).not.toHaveProperty("title");
        const health = seen.resources.find((entry) => entry.uri === "health://status");
        expect(Object.keys(health ?? {}).sort()).toEqual(["mimeType", "name", "uri"]);
      } finally {
        await client.close();
        await handle.close();
      }
    },
  );
});
