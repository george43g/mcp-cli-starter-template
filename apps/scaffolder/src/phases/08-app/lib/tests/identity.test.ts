import { startHttpServer } from "@george43g/mcp-kit";
import { listingGaps } from "@george43g/mcp-kit/testing";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { APP_ICON, monogramIcon, resourceScheme } from "../src/identity.js";
import { buildMcpServer } from "../src/index.js";
import { APP_WEBSITE, websiteFrom } from "../src/meta.js";

// Alone on its line, so formatting does not depend on the tool's name.
const HEALTH = "example-repo://server/health";

const ODD_NAMES = ["a", "a1", "my-tool", "a-", "a--b", "tool-mcp"] as const;

describe("resource scheme", () => {
  it.each(ODD_NAMES)("%s is a scheme the scaffolder can hand out", (name) => {
    const scheme = resourceScheme(name);
    const url = new URL(`${scheme}://server/health`);
    expect(url.protocol).toBe(`${scheme}:`);
  });

  it("makes a hand-renamed bin legal instead of stopping the app", () => {
    expect(resourceScheme("My_Tool")).toBe("my-tool");
    expect(resourceScheme("1tool")).toBe("app-1tool");
    expect(resourceScheme("has.dot")).toBe("has.dot");
    expect(resourceScheme("<b>")).toBe("app--b-");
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
    expect(websiteFrom({ repository: { url: "git+https://github.com/acme/my-tool.git" } })).toBe(
      "https://github.com/acme/my-tool",
    );
    expect(websiteFrom({ repository: "git@github.com:acme/my-tool.git" })).toBeUndefined();
    expect(websiteFrom({ repository: "github:acme/my-tool" })).toBeUndefined();
  });
});

describe("listing from a real client", { timeout: 30_000 }, () => {
  it("is complete, apart from a website no package field names", async () => {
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
      expect(listingGaps(wire)).toEqual(APP_WEBSITE ? [] : ["server: no website"]);
      expect(version?.title).toBe("example-repo");
      expect(version?.icons?.[0]?.src).toBe(APP_ICON);
      expect(resources.resources.map((resource) => resource.uri)).toContain(HEALTH);
      // Not listed, still readable by a client that kept the old address.
      const old = await client.readResource({ uri: "health://" });
      expect(old.contents[0]?.mimeType).toBe("application/json");
    } finally {
      await client.close();
      await handle.close();
    }
  });
});
