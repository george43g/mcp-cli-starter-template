import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { clearLogs, getLogs } from "@george43g/robustness";
import {
  Client as ClientV2,
  StreamableHTTPClientTransport as HttpV2,
} from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { StdioClientTransport as StdioV2 } from "@modelcontextprotocol/client/stdio";
import { Client as ClientV1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport as StdioV1 } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport as HttpV1 } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { buildDispatcher } from "./dispatch.js";
import {
  createMcpServer,
  loadSkillFolders,
  makeRegistry,
  startHttpServer,
  startStdio,
} from "./index.js";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
// The tsx CLI wrapper SIGKILLs a busy child and orphans the real one.
// Load the register hook instead. See TSX_IMPORT in apps/example-repo-mcp/scripts/stress-mcp.ts.
const tsxLoader = [
  "--import",
  pathToFileURL(createRequire(path.join(repoRoot, "package.json")).resolve("tsx")).href,
];
const fixture = path.resolve(import.meta.dirname, "dual-protocol.fixture.ts");
const modernMeta = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": { name: "dual", version: "0" },
  "io.modelcontextprotocol/clientCapabilities": {},
};
const children: ChildProcess[] = [];

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }
});

// Most cases start one to three Node processes through the tsx loader. One start
// is ~0.25 s on an idle laptop and ~1.8 s on a loaded machine, so Vitest's 5 s
// default failed on CI with nothing stuck.
describe("createServer serves both protocols", { timeout: 30_000 }, () => {
  it("rejects a call that passes both shapes or neither", async () => {
    // @ts-expect-error neither server nor createServer
    await expect(startStdio({ entrypoint: "t" })).rejects.toThrow(/exactly one/);
    await expect(
      // @ts-expect-error both server and createServer
      startStdio({ entrypoint: "t", server: {}, createServer: () => ({}) }),
    ).rejects.toThrow(/exactly one/);
    await expect(
      // @ts-expect-error neither server nor createServer
      startHttpServer({
        port: 0,
        bind: "127.0.0.1",
        getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
      }),
    ).rejects.toThrow(/exactly one/);
    await expect(
      startHttpServer({
        port: 0,
        bind: "127.0.0.1",
        getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
        // @ts-expect-error both: server is not a built server
        server: {},
        // @ts-expect-error both: createServer is not a factory
        createServer: () => ({}),
      }),
    ).rejects.toThrow(/exactly one/);
  });

  it.each(["v1", "v2"] as const)(
    "serves tools, resources and a skill to a %s client over stdio",
    async (era) => {
      const session = await connectStdio(era, { FIXTURE_SKILL_DIR: writeSkill() });
      try {
        if (era === "v2") {
          const client = session.client as ClientV2;
          expect(client.getProtocolEra()).toBe("modern");
          expect(client.getNegotiatedProtocolVersion()).toContain("2026-07-28");
          const tools = await client.listTools();
          expect(tools.tools.map((tool) => tool.name)).toContain("echo");
          const called = await client.callTool({ name: "echo", arguments: { x: "hi" } });
          expect(textOf(called)).toContain("hi");
          const first = await client.listResources();
          const second = await client.listResources();
          expect(first.resources.some((r) => r.uri === "health://status")).toBe(true);
          expect(names(first, "item://live")).not.toBe(names(second, "item://live"));
          const read = await client.readResource({ uri: "health://status" });
          expect(resourceText(read.contents[0] ?? {})).toBe("body:health://status");
          const skillUri = first.resources.find((r) => r.uri.includes("SKILL.md"))?.uri;
          expect(skillUri).toBeTruthy();
          const body = await client.readResource({ uri: skillUri ?? "" });
          expect(resourceText(body.contents[0] ?? {})).toContain("Hello from the skill");
          const skills = await new SkillsClient(client).list();
          expect(skills.skills.map((entry) => entry.frontmatter.name)).toContain("demo");
        } else {
          const client = session.client as ClientV1;
          const tools = await client.listTools();
          expect(tools.tools.map((tool) => tool.name)).toContain("echo");
          const called = await client.callTool(
            { name: "echo", arguments: { x: "hi" } },
            CallToolResultSchema,
          );
          expect(textOf(called)).toContain("hi");
          const listed = await client.listResources();
          expect(listed.resources.some((r) => r.uri === "health://status")).toBe(true);
          const read = await client.readResource({ uri: "health://status" });
          expect(resourceText(read.contents[0] ?? {})).toBe("body:health://status");
          const skillUri = listed.resources.find((r) => r.uri.includes("SKILL.md"))?.uri;
          expect(skillUri).toBeTruthy();
          const skillBody = await client.readResource({ uri: skillUri ?? "" });
          expect(resourceText(skillBody.contents[0] ?? {})).toContain("Hello from the skill");
        }
      } finally {
        await session.close();
      }
    },
  );

  it("serves tools, resources and a skill to a v1 and a v2 client over HTTP", async () => {
    const skill = writeSkill();
    const http = await startHttp({ FIXTURE_SKILL_DIR: skill });
    try {
      const v2 = await connectHttp(http.url, "v2");
      expect(v2.client.getProtocolEra()).toBe("modern");
      const tools = await v2.client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toContain("echo");
      const called = await v2.client.callTool({ name: "echo", arguments: { x: "ok" } });
      expect(textOf(called)).toContain("ok");
      const listed = await v2.client.listResources();
      expect(listed.resources.some((r) => r.uri === "health://status")).toBe(true);
      const skillUri = listed.resources.find((r) => r.uri.includes("SKILL.md"))?.uri ?? "";
      const body = await v2.client.readResource({ uri: skillUri });
      expect(resourceText(body.contents[0] ?? {})).toContain("Hello from the skill");
      const skills = await new SkillsClient(v2.client).list();
      expect(skills.skills.map((entry) => entry.frontmatter.name)).toContain("demo");
      await v2.close();

      const v1 = await connectHttp(http.url, "v1");
      const oldTools = await v1.client.listTools();
      expect(oldTools.tools.map((tool) => tool.name)).toContain("echo");
      const oldCall = await v1.client.callTool(
        { name: "echo", arguments: { x: "ok" } },
        CallToolResultSchema,
      );
      expect(textOf(oldCall)).toContain("ok");
      const oldListed = await v1.client.listResources();
      expect(oldListed.resources.some((r) => r.uri === "health://status")).toBe(true);
      const oldRead = await v1.client.readResource({ uri: "health://status" });
      expect(resourceText(oldRead.contents[0] ?? {})).toBe("body:health://status");
      const oldSkill = oldListed.resources.find((r) => r.uri.includes("SKILL.md"))?.uri ?? "";
      expect(oldSkill).toBeTruthy();
      const oldSkillBody = await v1.client.readResource({ uri: oldSkill });
      expect(resourceText(oldSkillBody.contents[0] ?? {})).toContain("Hello from the skill");
      await v1.close();
    } finally {
      await http.close();
    }
  });

  it("still serves a client that probes and then falls back to initialize", async () => {
    const child = spawnFixture({ FIXTURE_TRANSPORT: "stdio" });
    const lines = readLines(child.stdout);
    child.stdin?.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "server/discover",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "probe", version: "0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      })}\n`,
    );
    const discovered = await lines.next();
    expect(discovered).toMatchObject({ id: 1 });
    expect(discovered).not.toHaveProperty("error");
    child.stdin?.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "probe", version: "0" },
        },
      })}\n`,
    );
    const initialized = (await lines.next()) as { result?: { protocolVersion?: string } };
    expect(initialized.result?.protocolVersion).toBe("2025-06-18");
    child.stdin?.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list", params: {} })}\n`,
    );
    const tools = (await lines.next()) as { result?: { tools?: { name: string }[] } };
    expect(tools.result?.tools?.map((tool) => tool.name)).toContain("echo");
  });

  it("advertises no skills when MCP_DISABLE_SKILLS=1", async () => {
    const session = await connectStdio("v2", {
      FIXTURE_SKILL_DIR: writeSkill(),
      MCP_DISABLE_SKILLS: "1",
    });
    try {
      const caps = (session.client as ClientV2).getServerCapabilities() as {
        extensions?: Record<string, unknown>;
      };
      expect(caps.extensions?.["io.modelcontextprotocol/skills"]).toBeUndefined();
    } finally {
      await session.close();
    }
  });

  it("refuses a foreign Origin and allows localhost and a missing Origin", async () => {
    const http = await startHttp({});
    try {
      const foreign = await post(http.url, { origin: "https://evil.example" });
      expect(foreign.status).toBe(403);
      const local = await post(http.url, { origin: "http://127.0.0.1" });
      expect(local.status).not.toBe(403);
      const absent = await post(http.url, {});
      expect(absent.status).not.toBe(403);
    } finally {
      await http.close();
    }
  });

  it("shows a filter the request headers over HTTP", async () => {
    const http = await startHttp({});
    try {
      const hidden = await connectHttp(http.url, "v2");
      const without = await hidden.client.listTools();
      expect(without.tools.map((tool) => tool.name)).not.toContain("gated");
      await hidden.close();

      const shown = await connectHttp(http.url, "v2", { "x-role": "editor" });
      const withHeader = await shown.client.listTools();
      expect(withHeader.tools.map((tool) => tool.name)).toContain("gated");
      const called = await shown.client.callTool({ name: "gated", arguments: {} });
      expect(called.isError).not.toBe(true);
      await shown.close();
    } finally {
      await http.close();
    }
  });

  it("delivers cancellation to the handler on stdio and HTTP", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "dual-signal-")), "signal");
    const child = spawnFixture({ FIXTURE_TRANSPORT: "stdio", FIXTURE_SIGNAL_FILE: file });
    const lines = readLines(child.stdout);
    child.stdin?.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "cancel", version: "0" },
        },
      })}\n${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n${JSON.stringify(
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "wait", arguments: {} },
        },
      )}\n${JSON.stringify({
        jsonrpc: "2.0",
        method: "notifications/cancelled",
        params: { requestId: 2 },
      })}\n`,
    );
    await lines.next();
    await expect.poll(() => readMaybe(file)).toContain("aborted");

    const httpFile = path.join(mkdtempSync(path.join(tmpdir(), "dual-signal-")), "signal");
    const http = await startHttp({ FIXTURE_SIGNAL_FILE: httpFile });
    try {
      const controller = new AbortController();
      const pending = fetch(`${http.url}/mcp`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          authorization: "Bearer fixture-token",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "wait", arguments: {} },
        }),
      });
      await expect.poll(() => readMaybe(httpFile), { timeout: 10_000 }).toContain("started");
      controller.abort();
      await pending.catch(() => undefined);
      await expect.poll(() => readMaybe(httpFile), { timeout: 4_000 }).toContain("aborted");
    } finally {
      await http.close();
    }
  });

  it("delivers cancellation on protocol 2026-07-28 over stdio and HTTP", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "dual-signal-")), "signal");
    const child = spawnFixture({ FIXTURE_TRANSPORT: "stdio", FIXTURE_SIGNAL_FILE: file });
    child.stdin?.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "wait", arguments: {}, _meta: modernMeta },
      })}\n${JSON.stringify({
        jsonrpc: "2.0",
        method: "notifications/cancelled",
        params: { requestId: 2, _meta: modernMeta },
      })}\n`,
    );
    await expect.poll(() => readMaybe(file), { timeout: 4_000 }).toContain("aborted");

    const httpFile = path.join(mkdtempSync(path.join(tmpdir(), "dual-signal-")), "signal");
    const http = await startHttp({ FIXTURE_SIGNAL_FILE: httpFile });
    try {
      const controller = new AbortController();
      const pending = fetch(`${http.url}/mcp`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          authorization: "Bearer fixture-token",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "tools/call",
          "mcp-name": "wait",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "wait", arguments: {}, _meta: modernMeta },
        }),
      });
      await expect.poll(() => readMaybe(httpFile), { timeout: 10_000 }).toContain("started");
      controller.abort();
      await pending.catch(() => undefined);
      await expect.poll(() => readMaybe(httpFile), { timeout: 4_000 }).toContain("aborted");
    } finally {
      await http.close();
    }
  });

  it("loads skills in-process and serves the factory over HTTP here", async () => {
    const skill = writeSkill();
    const loaded = await loadSkillFolders([skill]);
    expect(loaded?.entries.length).toBeGreaterThan(0);
    if (!loaded) throw new Error("skill did not load");
    expect(await loadSkillFolders([path.join(skill, "missing")])).toBeUndefined();

    const link = path.join(mkdtempSync(path.join(tmpdir(), "dual-link-")), "linked");
    symlinkSync(skill, link);
    expect(await loadSkillFolders([link])).toBeUndefined();

    process.env.MCP_DISABLE_SKILLS = "1";
    try {
      expect(await loadSkillFolders([skill])).toBeUndefined();
    } finally {
      delete process.env.MCP_DISABLE_SKILLS;
    }

    const registry = makeRegistry(
      [
        {
          name: "echo",
          description: "Echo",
          input: z.object({ x: z.string() }),
          output: z.object({ y: z.string() }),
          annotations: { readOnlyHint: true },
          handler: async ({ x }: { x: string }) => ({ y: x }),
        },
      ],
      {
        filter: (_tool, ctx) => ctx.requestInfo?.headers["x-role"] !== "deny",
      },
    );
    const dispatch = buildDispatcher({ registry });
    const handle = await startHttpServer({
      createServer: () =>
        createMcpServer({
          name: "in-process",
          version: "0.0.0",
          registry,
          dispatch,
          skills: loaded,
          resources: {
            list: () => [
              { uri: "health://status", name: "status", mimeType: "text/plain" },
              { uri: "item://live", name: "live", mimeType: "text/plain" },
            ],
            listTemplates: () => [{ uriTemplate: "item://{id}", name: "item" }],
            read: async (uri: string) => ({ uri, mimeType: "text/plain", text: uri }),
          },
        }),
      port: 0,
      bind: "127.0.0.1",
      token: "fixture-token",
      getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
    });
    try {
      const client = await connectHttp(handle.url, "v2", { "x-role": "editor" });
      const tools = await client.client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toContain("echo");
      const called = await client.client.callTool({ name: "echo", arguments: { x: "in" } });
      expect(textOf(called)).toContain("in");
      const listed = await client.client.listResources();
      expect(listed.resources.some((resource) => resource.uri === "health://status")).toBe(true);
      const read = await client.client.readResource({ uri: "health://status" });
      expect(resourceText(read.contents[0])).toBe("health://status");
      await client.close();
    } finally {
      await handle.close();
    }
  });

  it("closes an open subscriptions/listen stream before the HTTP socket", async () => {
    const registry = makeRegistry([]);
    const handle = await startHttpServer({
      createServer: () =>
        createMcpServer({
          name: "close",
          version: "0.0.0",
          registry,
          dispatch: buildDispatcher({ registry }),
          resources: {
            list: () => [{ uri: "a://b", name: "a" }],
            read: (uri: string) => ({ uri, mimeType: "text/plain", text: "" }),
          },
        }),
      port: 0,
      bind: "127.0.0.1",
      token: "t",
      getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
      log: () => {},
    });
    let ended = false;
    let status = 0;
    let bytes = "";
    const req = http.request(
      `${handle.url}/mcp`,
      {
        method: "POST",
        headers: {
          authorization: "Bearer t",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "subscriptions/listen",
        },
      },
      (res) => {
        status = res.statusCode ?? 0;
        res.on("data", (chunk: Buffer) => {
          bytes += chunk.toString("utf8");
        });
        res.on("end", () => {
          ended = true;
        });
      },
    );
    req.on("error", () => {});
    req.end(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "subscriptions/listen",
        params: { notifications: { resourcesListChanged: true }, _meta: modernMeta },
      }),
    );
    try {
      await expect.poll(() => bytes.length, { timeout: 4_000 }).toBeGreaterThan(0);
      expect(status).toBe(200);
      expect(ended).toBe(false);
      const outcome = await Promise.race([
        handle.close().then(() => "closed" as const),
        new Promise<"open">((resolve) => setTimeout(() => resolve("open"), 5_000)),
      ]);
      expect(outcome).toBe("closed");
    } finally {
      req.destroy();
    }
  }, 15_000);

  it("keeps tools working when resource listing throws while building", async () => {
    clearLogs();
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
    const handle = await startHttpServer({
      createServer: () =>
        createMcpServer({
          name: "throw-list",
          version: "0.0.0",
          registry,
          dispatch: buildDispatcher({ registry }),
          resources: {
            list: () => {
              throw new Error("list broke");
            },
            listTemplates: () => {
              throw new Error("templates broke");
            },
            read: (uri: string) => ({ uri, mimeType: "text/plain", text: uri }),
          },
        }),
      port: 0,
      bind: "127.0.0.1",
      token: "fixture-token",
      getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
      log: () => {},
    });
    try {
      const client = await connectHttp(handle.url, "v2");
      const tools = await client.client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toContain("echo");
      const logged = getLogs().join("\n");
      expect(logged).toContain("resources_list_failed");
      expect(logged).toContain("resources_list_templates_failed");
      await client.close();
    } finally {
      await handle.close();
    }
  });

  it("cancels an old client's tool on disconnect even after a garbage collection", async () => {
    // Deterministic form of a 1-in-10 failure under load. See `openResponse` in http.ts.
    setFlagsFromString("--expose_gc");
    const gc = runInNewContext("gc") as () => void;
    let started = () => {};
    let aborted = false;
    const running = new Promise<void>((resolve) => {
      started = resolve;
    });
    const registry = makeRegistry([
      {
        name: "wait",
        description: "Resolves when its abort signal fires",
        input: z.object({}),
        output: z.object({}),
        annotations: { readOnlyHint: true },
        handler: (_input: object, signal?: AbortSignal) =>
          new Promise<object>((resolve) => {
            signal?.addEventListener("abort", () => {
              aborted = true;
              resolve({});
            });
            started();
          }),
      },
    ]);
    const dispatch = buildDispatcher({ registry });
    const handle = await startHttpServer({
      createServer: () => createMcpServer({ name: "gc", version: "0.0.0", registry, dispatch }),
      port: 0,
      bind: "127.0.0.1",
      token: "fixture-token",
      getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
      log: () => {},
    });
    try {
      const controller = new AbortController();
      const pending = fetch(`${handle.url}/mcp`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          authorization: "Bearer fixture-token",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "wait", arguments: {} },
        }),
      }).catch(() => undefined);
      await running;
      for (let i = 0; i < 3; i++) {
        gc();
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      controller.abort();
      await pending;
      await expect.poll(() => aborted, { timeout: 4_000 }).toBe(true);
    } finally {
      await handle.close();
    }
  });

  it("writes the stdin_eof shutdown marker exactly once", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "dual-eof-"));
    const child = spawnFixture({
      FIXTURE_TRANSPORT: "stdio",
      MCP_LOG_DIR: dir,
      MCP_LOG_TO_FILE: "1",
    });
    child.stdin?.end();
    const [code] = (await once(child, "exit")) as [number | null];
    expect(code).toBe(0);
    const reasons = shutdownReasons(dir);
    expect(reasons).toEqual(["stdin_eof"]);
  });
});

function writeSkill(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "dual-skill-"));
  const folder = path.join(dir, "demo");
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    path.join(folder, "SKILL.md"),
    "---\nname: demo\ndescription: Demo skill.\n---\n\nHello from the skill.\n",
  );
  return folder;
}

async function connectStdio(era: "v1" | "v2", extra: Record<string, string>) {
  const env = {
    ...process.env,
    FIXTURE_TRANSPORT: "stdio",
    ...extra,
  } as Record<string, string>;
  const params = {
    command: process.execPath,
    args: [...tsxLoader, fixture],
    cwd: repoRoot,
    env,
    stderr: "pipe" as const,
  };
  if (era === "v1") {
    const client = new ClientV1({ name: "v1", version: "0" });
    await client.connect(new StdioV1(params));
    return { client, close: () => client.close() };
  }
  const client = new ClientV2(
    { name: "v2", version: "0" },
    { versionNegotiation: { mode: "auto" } },
  );
  await client.connect(new StdioV2(params));
  return { client, close: () => client.close() };
}

async function startHttp(extra: Record<string, string>) {
  const child = spawnFixture({
    FIXTURE_TRANSPORT: "http",
    MCP_HTTP_TOKEN: "fixture-token",
    ...extra,
  });
  let buffered = "";
  const url = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no listen line\n${buffered}`)), 8_000);
    child.stderr?.on("data", (chunk: Buffer) => {
      buffered += chunk.toString("utf8");
      const match = buffered.match(/MCP HTTP listening on (http:\/\/\S+)/);
      if (match?.[1]) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`fixture exited ${code}\n${buffered}`));
    });
  });
  return {
    url,
    close: async () => {
      child.kill("SIGTERM");
      await once(child, "exit").catch(() => undefined);
    },
  };
}

async function connectHttp(
  url: string,
  era: "v1",
  headers?: Record<string, string>,
): Promise<{ client: ClientV1; close: () => Promise<void> }>;
async function connectHttp(
  url: string,
  era: "v2",
  headers?: Record<string, string>,
): Promise<{ client: ClientV2; close: () => Promise<void> }>;
async function connectHttp(url: string, era: "v1" | "v2", headers: Record<string, string> = {}) {
  const requestInit = { headers: { authorization: "Bearer fixture-token", ...headers } };
  const endpoint = new URL(`${url}/mcp`);
  if (era === "v1") {
    const client = new ClientV1({ name: "http", version: "0" });
    await client.connect(
      new HttpV1(endpoint, { requestInit }) as Parameters<ClientV1["connect"]>[0],
    );
    return { client, close: () => client.close() };
  }
  const client = new ClientV2(
    { name: "http", version: "0" },
    { versionNegotiation: { mode: "auto" } },
  );
  await client.connect(new HttpV2(endpoint, { requestInit }));
  return { client, close: () => client.close() };
}

function spawnFixture(extra: Record<string, string>): ChildProcess {
  const child = spawn(process.execPath, [...tsxLoader, fixture], {
    cwd: repoRoot,
    env: { ...process.env, ...extra },
    stdio: ["pipe", "pipe", "pipe"],
  });
  children.push(child);
  return child;
}

function readLines(stream: NodeJS.ReadableStream | null) {
  let buffered = "";
  const waiting: Array<(line: unknown) => void> = [];
  const queued: unknown[] = [];
  stream?.on("data", (chunk: Buffer) => {
    buffered += chunk.toString("utf8");
    let nl = buffered.indexOf("\n");
    while (nl !== -1) {
      const line = buffered.slice(0, nl);
      buffered = buffered.slice(nl + 1);
      if (line.trim()) {
        const parsed = JSON.parse(line) as unknown;
        const waiter = waiting.shift();
        if (waiter) waiter(parsed);
        else queued.push(parsed);
      }
      nl = buffered.indexOf("\n");
    }
  });
  return {
    next: () =>
      new Promise<unknown>((resolve, reject) => {
        const ready = queued.shift();
        if (ready !== undefined) {
          resolve(ready);
          return;
        }
        const timer = setTimeout(() => reject(new Error("timed out waiting for a message")), 8_000);
        waiting.push((line) => {
          clearTimeout(timer);
          resolve(line);
        });
      }),
  };
}

function textOf(result: unknown): string {
  const content = (result as { content?: { type?: string; text?: string }[] }).content ?? [];
  return content
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
}

function resourceText(block: unknown): string {
  if (block !== null && typeof block === "object" && "text" in block) {
    const text = (block as { text?: unknown }).text;
    return typeof text === "string" ? text : "";
  }
  return "";
}

function names(
  listed: { resources: { uri: string; name: string }[] },
  uri: string,
): string | undefined {
  return listed.resources.find((resource) => resource.uri === uri)?.name;
}

function readMaybe(file: string): string {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

function shutdownReasons(dir: string): string[] {
  const reasons: string[] = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".ndjson"))) {
    for (const line of readFileSync(path.join(dir, file), "utf8").split("\n")) {
      if (!line.trim()) continue;
      const parsed = JSON.parse(line) as { msg?: string; data?: { reason?: string } };
      if (parsed.msg === "shutdown" && parsed.data?.reason) reasons.push(parsed.data.reason);
    }
  }
  return reasons;
}

async function post(url: string, headers: Record<string, string>): Promise<{ status: number }> {
  const res = await fetch(`${url}/mcp`, {
    method: "POST",
    headers: {
      authorization: "Bearer fixture-token",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
  });
  await res.text().catch(() => "");
  return { status: res.status };
}
