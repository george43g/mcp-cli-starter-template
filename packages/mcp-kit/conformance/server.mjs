/**
 * The server the official conformance suite runs against: the tools and
 * resources its scenarios ask for by name, built with this kit's public API.
 * Only what the kit supports is here. baseline-*.yml names the rest and why.
 */

import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  buildDispatcher,
  createMcpServer,
  loadSkillFolders,
  makeRegistry,
  startHttpServer,
} from "../dist/index.js";

// A 1x1 PNG.
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

const readOnly = { readOnlyHint: true };
const none = z.object({});

const tools = [
  {
    name: "test_simple_text",
    description: "Returns plain text",
    input: none,
    output: z.object({ text: z.string() }),
    annotations: readOnly,
    handler: async () => ({ text: "This is a simple text response for testing." }),
    toText: (result) => result.text,
  },
  {
    name: "test_image_content",
    description: "Returns an image",
    input: none,
    output: z.object({ ok: z.boolean() }),
    annotations: readOnly,
    handler: async () => ({ ok: true }),
    toContent: () => [{ type: "image", data: PNG, mimeType: "image/png" }],
  },
  {
    name: "test_error_handling",
    description: "Always fails",
    input: none,
    output: none,
    annotations: readOnly,
    handler: async () => {
      throw new Error("This tool intentionally returns an error for testing");
    },
  },
];

const resources = {
  list: () => [
    { uri: "test://static-text", name: "static-text", mimeType: "text/plain" },
    { uri: "test://static-binary", name: "static-binary", mimeType: "image/png" },
  ],
  listTemplates: () => [
    {
      uriTemplate: "test://template/{id}/data",
      name: "template",
      mimeType: "application/json",
    },
  ],
  read: (uri) => {
    if (uri === "test://static-text") {
      return {
        uri,
        mimeType: "text/plain",
        text: "This is the content of the static text resource.",
      };
    }
    if (uri === "test://static-binary") return { uri, mimeType: "image/png", blob: PNG };
    const id = /^test:\/\/template\/([^/]+)\/data$/.exec(uri)?.[1];
    if (id === undefined) throw new Error(`unknown resource URI "${uri}"`);
    return {
      uri,
      mimeType: "application/json",
      text: JSON.stringify({ id, templateTest: true, data: `Data for ID: ${id}` }),
    };
  },
};

const registry = makeRegistry(tools);
const dispatch = buildDispatcher({ registry });
const skills = await loadSkillFolders([
  fileURLToPath(new URL("./skills/conformance-notes", import.meta.url)),
]);
if (!skills) throw new Error("the fixture's skill did not load");

await startHttpServer({
  port: Number(process.env.MCP_HTTP_PORT),
  bind: "127.0.0.1",
  getCounters: () => ({ toolCalls: 0, recentErrors: 0 }),
  createServer: () =>
    createMcpServer({
      name: "mcp-kit-conformance",
      version: "0.0.0",
      registry,
      dispatch,
      resources,
      skills,
    }),
});
