import { startHttpServer } from "@george43g/mcp-kit";
import { listingGaps } from "@george43g/mcp-kit/testing";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { monogramIcon, resourceScheme } from "../src/identity.js";
import { buildMcpServer } from "../src/index.js";
import { websiteFrom } from "../src/meta.js";

const ODD_NAMES = ["a", "a1", "my-tool", "a-", "a--b", "tool-mcp"] as const;

describe("resource scheme", () => {
  it.each(ODD_NAMES)("%s is a scheme the scaffolder can hand out", (name) => {
    const scheme = resourceScheme(name);
    const url = new URL(`${scheme}://server/health`);
    expect(url.protocol).toBe(`${scheme}:`);
  });

  it("rejects a name the scaffolder rejects", () => {
    expect(() => resourceScheme("1tool")).toThrow(/scaffolder/);
    expect(() => resourceScheme("My-Tool")).toThrow(/scaffolder/);
    expect(() => resourceScheme("has.dot")).toThrow(/scaffolder/);
  });
});

describe("monogram", () => {
  it("is stable for a name and different for another", () => {
    expect(monogramIcon("my-tool")).toBe(monogramIcon("my-tool"));
    expect(monogramIcon("my-tool")).not.toBe(monogramIcon("other-tool"));
    const src = monogramIcon("a");
    expect(new URL(src).protocol).toBe("data:");
    expect(decodeURIComponent(src.slice("data:image/svg+xml,".length))).toContain(">A<");
  });
});

describe("websiteFrom", () => {
  it("uses homepage, then repository, and invents nothing", () => {
    expect(websiteFrom({})).toBeUndefined();
    expect(websiteFrom({ homepage: "  " })).toBeUndefined();
    expect(websiteFrom({ homepage: " https://example.com " })).toBe("https://example.com");
    expect(websiteFrom({ repository: { url: "https://github.com/acme/my-tool" } })).toBe(
      "https://github.com/acme/my-tool",
    );
    expect(
      websiteFrom({ homepage: "https://home.example", repository: "https://other.example" }),
    ).toBe("https://home.example");
  });
});

describe("listing from a real client", { timeout: 30_000 }, () => {
  it("is complete except the website this package does not name", async () => {
    const handle = await startHttpServer({
      createServer: buildMcpServer,
      port: 0,
      bind: "127.0.0.1",
      token: "identity-token",
      getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
      log: () => {},
    });
    const client = new Client(
      { name: "identity", version: "0" },
      { versionNegotiation: { mode: "auto" } },
    );
    try {
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`${handle.url}/mcp`), {
          requestInit: { headers: { authorization: "Bearer identity-token" } },
        }),
      );
      const version = client.getServerVersion();
      const tools = await client.listTools();
      const resources = await client.listResources();
      const templates = await client.listResourceTemplates();
      // The client types carry `field?: T | undefined`. The wire does not.
      const wire = JSON.parse(
        JSON.stringify({
          server: version,
          tools: tools.tools,
          resources: [...resources.resources, ...templates.resourceTemplates],
        }),
      );
      expect(listingGaps(wire)).toEqual(["server: no website"]);
      expect(version?.title).toBe("example-repo");
      expect(version?.icons?.[0]?.src).toBe(monogramIcon("example-repo"));
      expect(resources.resources.map((resource) => resource.uri)).toContain(
        "example-repo://server/health",
      );
    } finally {
      await client.close();
      await handle.close();
    }
  });
});
