/**
 * Child process for the dual-protocol tests. stdio owns stdout, so the HTTP
 * listen URL is the existing stderr line from `startHttpServer`.
 */

import { appendFileSync } from "node:fs";
import { z } from "zod";
import {
  buildDispatcher,
  createMcpServer,
  loadSkillFolders,
  makeRegistry,
  startHttpServer,
  startStdio,
} from "./index.js";
import type { ToolDefinition } from "./tool-registry.js";

const signalFile = process.env.FIXTURE_SIGNAL_FILE;

const echo: ToolDefinition = {
  name: "echo",
  description: "Echo",
  input: z.object({ x: z.string() }),
  output: z.object({ y: z.string() }),
  annotations: { readOnlyHint: true },
  handler: async ({ x }) => ({ y: x }),
};

const gated: ToolDefinition = {
  name: "gated",
  description: "Visible only when x-role is editor",
  input: z.object({}),
  output: z.object({ ok: z.literal(true) }),
  annotations: { readOnlyHint: true },
  handler: async () => ({ ok: true as const }),
};

const wait: ToolDefinition = {
  name: "wait",
  description: "Resolves when its abort signal fires",
  input: z.object({}),
  output: z.object({ y: z.string() }),
  annotations: { readOnlyHint: true },
  handler: async (_input, signal) => {
    if (signalFile) appendFileSync(signalFile, "started\n");
    await new Promise<void>((resolve) => {
      const finish = () => {
        if (signalFile) appendFileSync(signalFile, "aborted\n");
        resolve();
      };
      if (signal?.aborted) {
        finish();
        return;
      }
      signal?.addEventListener("abort", finish, { once: true });
    });
    return { y: "done" };
  },
};

let live = 0;

async function main(): Promise<void> {
  const skillDir = process.env.FIXTURE_SKILL_DIR;
  const skills = skillDir ? await loadSkillFolders(skillDir.split(",")) : undefined;
  const registry = makeRegistry([echo, gated, wait], {
    filter: (tool, ctx) => {
      if (tool.name !== "gated") return true;
      const raw = ctx.requestInfo?.headers["x-role"];
      const value = Array.isArray(raw) ? raw[0] : raw;
      return value === "editor";
    },
  });
  const dispatch = buildDispatcher({ registry });
  const resources = {
    list: () => {
      live += 1;
      return [
        { uri: "health://status", name: "status", mimeType: "text/plain" },
        { uri: "item://live", name: `live-${live}`, mimeType: "text/plain" },
      ];
    },
    listTemplates: () => [{ uriTemplate: "item://{id}", name: "item", mimeType: "text/plain" }],
    read: async (uri: string) => ({ uri, mimeType: "text/plain", text: `body:${uri}` }),
  };

  const createServer = () =>
    createMcpServer({
      name: "dual-fixture",
      version: "0.0.0",
      registry,
      dispatch,
      resources,
      ...(skills ? { skills } : {}),
    });

  if (process.env.FIXTURE_TRANSPORT === "http") {
    const allowed = process.env.FIXTURE_ALLOWED_ORIGINS;
    await startHttpServer({
      createServer,
      port: 0,
      bind: "127.0.0.1",
      token: "fixture-token",
      getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
      ...(allowed ? { allowedOrigins: allowed.split(",") } : {}),
    });
    return;
  }

  await startStdio({ createServer, entrypoint: "dual-fixture" });
}

main().catch((err) => {
  process.stderr.write(`dual-fixture: ${(err as Error).stack ?? (err as Error).message}\n`);
  process.exit(1);
});
