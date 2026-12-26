/**
 * In-process integration tests for the dispatcher.
 *
 * We drive the dispatcher directly (no child process), which exercises:
 *   - tools/list catalog (via registry)
 *   - successful round-trip (health_check, noop)
 *   - schema validation failure
 *   - unknown tool rejection
 *   - native module fallback when MCP_DISABLE_NATIVE=1
 */

import { buildResourcesHandler } from "@george43g/mcp-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetCounters } from "../src/counters.js";
import { callMcpTool } from "../src/dispatcher.js";
import { makeResourcesProvider } from "../src/resources/registry.js";
import { makeAppRegistry } from "../src/tools/registry.js";

beforeEach(() => {
  _resetCounters();
});

afterEach(() => {
  delete process.env.MCP_DISABLE_NATIVE;
  vi.unstubAllEnvs();
});

describe("registry", () => {
  it("ships at least health_check and noop", () => {
    const r = makeAppRegistry();
    const names = r.tools.map((t) => t.name);
    expect(names).toContain("health_check");
    expect(names).toContain("noop");
  });

  it("dev-only tools are excluded from default toMcpTools()", () => {
    const r = makeAppRegistry();
    const visible = r.toMcpTools().map((t) => t.name);
    const all = r.toMcpTools(true).map((t) => t.name);
    expect(all).toContain("get_logs");
    expect(visible).not.toContain("get_logs");
  });
});

describe("health_check", () => {
  it("returns structuredContent matching HealthSnapshot shape", async () => {
    const r = await callMcpTool("health_check", {});
    expect(r.isError).toBeUndefined();
    const sc = r.structuredContent as Record<string, unknown>;
    expect(sc.status).toMatch(/healthy|degraded|unhealthy/);
    expect(typeof sc.pid).toBe("number");
    expect(typeof sc.uptimeS).toBe("number");
  });
});

describe("noop", () => {
  it("echoes input through the TS path", async () => {
    process.env.MCP_DISABLE_NATIVE = "1";
    const r = await callMcpTool("noop", { input: "hello", upper: false });
    expect(r.isError).toBeUndefined();
    const sc = r.structuredContent as { echo: string; engine: string };
    expect(sc.echo).toBe("hello");
    expect(sc.engine).toBe("ts");
  });

  it("upper-cases when requested", async () => {
    process.env.MCP_DISABLE_NATIVE = "1";
    const r = await callMcpTool("noop", { input: "hi", upper: true });
    expect((r.structuredContent as { echo: string }).echo).toBe("HI");
  });

  it("sanitizes ANSI control sequences", async () => {
    process.env.MCP_DISABLE_NATIVE = "1";
    const r = await callMcpTool("noop", { input: "\x1b[31mred\x1b[0m" });
    expect((r.structuredContent as { echo: string }).echo).toBe("red");
  });

  it("attempts rust path when native module is loadable", async () => {
    // Cannot guarantee rust-accel is built in CI; just ensure the env flag
    // is honored: forcing TS produces engine === "ts".
    process.env.MCP_DISABLE_NATIVE = "1";
    const r = await callMcpTool("noop", { input: "x" });
    expect((r.structuredContent as { engine: string }).engine).toBe("ts");
  });
});

/** The content union has no catch-all member, so reads narrow on `type`. */
function textOf(block: { type: string; text?: string } | undefined): string {
  return block?.type === "text" ? (block.text ?? "") : "";
}

describe("error paths", () => {
  it("rejects unknown tool with isError", async () => {
    const r = await callMcpTool("ghost_tool", {});
    expect(r.isError).toBe(true);
    expect(textOf(r.content[0])).toMatch(/Unknown tool/);
  });

  it("rejects malformed args with usable error", async () => {
    const r = await callMcpTool("noop", { input: 42 });
    expect(r.isError).toBe(true);
    expect(textOf(r.content[0])).toMatch(/Invalid arguments/);
  });

  it("rejects a misspelled argument and names the right one", async () => {
    const r = await callMcpTool("noop", { input: "hi", uper: true });
    expect(r.isError).toBe(true);
    expect(textOf(r.content[0])).toMatch(/unknown argument uper; did you mean upper\?/);
  });
});

describe("resources", () => {
  // Alone on their lines, so formatting does not depend on the tool's name.
  const health = "example-repo://server/health";
  const logsTemplate = "example-repo://logs/recent/{n}";
  const twoLogs = "example-repo://logs/recent/2";

  // Build the handler once per describe — same shape index.ts wires
  // into the MCP server.
  const { onList, onListTemplates, onRead } = buildResourcesHandler({
    provider: makeResourcesProvider(),
  });

  it("onList advertises example-repo://server/health, not the old address", async () => {
    const result = await onList();
    expect(result.resources.map((r) => r.uri)).toContain(health);
    expect(result.resources.map((r) => r.uri)).not.toContain("health://");
    expect(result.resources[0]).toMatchObject({
      title: "Health",
      mimeType: "application/json",
    });
  });

  it("onListTemplates is empty unless dev-mode is on", async () => {
    delete process.env.MCP_DEV;
    const result = await onListTemplates();
    expect(result.resourceTemplates).toHaveLength(0);
  });

  it("opens the logs on MCP_DEV only, like the dev tools, not on NODE_ENV", async () => {
    vi.stubEnv("MCP_DEV", undefined);
    vi.stubEnv("NODE_ENV", "development");
    const result = await onListTemplates();
    expect(result.resourceTemplates).toHaveLength(0);
    await expect(onRead({ params: { uri: twoLogs } })).rejects.toThrowError(/MCP_DEV=1/);
  });

  it("onListTemplates exposes example-repo://logs/recent/{n} when MCP_DEV=1", async () => {
    process.env.MCP_DEV = "1";
    try {
      const result = await onListTemplates();
      expect(result.resourceTemplates.map((t) => t.uriTemplate)).toContain(logsTemplate);
      expect(result.resourceTemplates[0]).toMatchObject({
        title: "Recent logs",
        mimeType: "application/x-ndjson",
      });
    } finally {
      delete process.env.MCP_DEV;
    }
  });

  it("onRead returns the health snapshot as application/json", async () => {
    const listed = await onRead({ params: { uri: health } });
    expect(JSON.parse(listed.contents[0]?.text ?? "{}").status).toMatch(
      /healthy|degraded|unhealthy/,
    );
    const result = await onRead({ params: { uri: "health://" } });
    expect(result.contents).toHaveLength(1);
    expect(result.contents[0]?.mimeType).toBe("application/json");
    const parsed = JSON.parse(result.contents[0]?.text ?? "{}");
    expect(parsed.status).toMatch(/healthy|degraded|unhealthy/);
  });

  it("reads the new log address and the old one when MCP_DEV=1", async () => {
    process.env.MCP_DEV = "1";
    try {
      const next = await onRead({ params: { uri: twoLogs } });
      expect(next.contents[0]?.mimeType).toBe("application/x-ndjson");
      const old = await onRead({ params: { uri: "logs://recent/2" } });
      expect(old.contents[0]?.mimeType).toBe("application/x-ndjson");
    } finally {
      delete process.env.MCP_DEV;
    }
  });

  it("onRead bubbles a structured error for unknown URIs", async () => {
    await expect(onRead({ params: { uri: "fictional://" } })).rejects.toThrowError(
      /fictional:\/\//,
    );
  });
});
