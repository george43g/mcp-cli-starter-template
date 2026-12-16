/**
 * One factory-built server for both protocol eras.
 *
 * Skills attach before any resource registration: the SDK's skills extension
 * refuses a server that already handles resources. Tool handlers stay on the
 * low-level server so the registry and dispatcher keep their existing contracts.
 */

import { debug, error, info, warn } from "@george43g/robustness";
import type { RequestInfo } from "@modelcontextprotocol/sdk/types.js";
import type {
  CallToolResult,
  ListToolsResult,
  McpServer,
  ReadResourceResult,
  ServerContext,
} from "@modelcontextprotocol/server";
import type { SkillCatalog } from "@modelcontextprotocol/server/ext/skills";
import type { Dispatch } from "./dispatch.js";
import {
  buildResourcesHandler,
  dropRefusedFields,
  type Icon,
  type ResourceTemplate as KitTemplate,
  type ResourceAnnotations,
  type ResourcesProvider,
} from "./resources.js";
import type { ToolFilterContext, ToolRegistry } from "./tool-registry.js";

export interface CreateMcpServerOptions {
  name: string;
  version: string;
  /** Human-readable name. `name` stays the programmatic id. */
  title?: string | undefined;
  description?: string | undefined;
  websiteUrl?: string | undefined;
  icons?: Icon[] | undefined;
  instructions?: string | undefined;
  registry: ToolRegistry;
  dispatch: Dispatch;
  includeDevOnly?: boolean;
  resources?: ResourcesProvider | undefined;
  skills?: SkillCatalog | undefined;
}

export async function createMcpServer(opts: CreateMcpServerOptions): Promise<McpServer> {
  const { McpServer, ProtocolError, ProtocolErrorCode, ResourceNotFoundError, ResourceTemplate } =
    await import("@modelcontextprotocol/server");
  const mcp = new McpServer(
    {
      name: opts.name,
      version: opts.version,
      ...(opts.title !== undefined ? { title: opts.title } : {}),
      ...(opts.description !== undefined ? { description: opts.description } : {}),
      ...(opts.websiteUrl !== undefined ? { websiteUrl: opts.websiteUrl } : {}),
      ...(opts.icons !== undefined ? { icons: opts.icons } : {}),
    },
    {
      capabilities: { tools: {} },
      ...(opts.instructions !== undefined ? { instructions: opts.instructions } : {}),
      logger: sdkLogger,
    },
  );

  opts.skills?.attach(mcp);

  const includeDevOnly = opts.includeDevOnly ?? false;
  mcp.server.setRequestHandler("tools/list", async (_request, ctx) => ({
    // The registry's schema type is the v1 SDK's. The wire document is the
    // same JSON; v2 only narrows nested values to JSON.
    tools: opts.registry.toMcpTools(includeDevOnly, filterContext(ctx)) as ListToolsResult["tools"],
  }));
  mcp.server.setRequestHandler("tools/call", async (request, ctx) => {
    const result = await opts.dispatch(
      request.params.name,
      request.params.arguments,
      ctx.mcpReq.signal,
      filterContext(ctx),
    );
    return result as CallToolResult;
  });

  if (opts.resources) {
    await registerResources(mcp, opts.resources, ResourceTemplate);
    // The SDK reads only registered addresses. The app's read() decides, as on
    // the `server` path, so an app can answer an address it stopped listing.
    const { onRead } = buildResourcesHandler({ provider: opts.resources });
    // biome-ignore lint/complexity/useLiteralKeys: the accessor is protected
    const registered = mcp.server["_getRequestHandler"]("resources/read");
    if (registered) {
      mcp.server.setRequestHandler("resources/read", async (request, ctx) => {
        try {
          return (await registered(
            { jsonrpc: "2.0", id: ctx.mcpReq.id, ...request },
            ctx,
          )) as ReadResourceResult;
        } catch (err) {
          if (!(err instanceof ResourceNotFoundError)) throw err;
          try {
            return asReadResult(await onRead(request));
          } catch (refused) {
            throw new ProtocolError(
              ProtocolErrorCode.InvalidParams,
              refused instanceof Error ? refused.message : String(refused),
              { uri: request.params.uri },
            );
          }
        }
      });
    }
  }
  return mcp;
}

const sdkLogger = {
  debug: (message: unknown) => debug("mcp_sdk", { message: String(message) }),
  info: (message: unknown) => info("mcp_sdk", { message: String(message) }),
  warn: (message: unknown) => warn("mcp_sdk", { message: String(message) }),
  error: (message: unknown) => error("mcp_sdk", { message: String(message) }),
};

function filterContext(ctx: ServerContext): ToolFilterContext {
  const req = ctx.http?.req;
  let requestInfo: RequestInfo | undefined;
  if (req) {
    const headers: Record<string, string> = {};
    req.headers.forEach((value, key) => {
      headers[key] = value;
    });
    requestInfo = { headers, url: new URL(req.url) };
  }
  return {
    ...(ctx.http?.authInfo !== undefined ? { authInfo: ctx.http.authInfo } : {}),
    ...(ctx.sessionId !== undefined ? { sessionId: ctx.sessionId } : {}),
    ...(requestInfo !== undefined ? { requestInfo } : {}),
  };
}

type SdkTemplate = typeof import("@modelcontextprotocol/server").ResourceTemplate;

async function registerResources(
  mcp: McpServer,
  provider: ResourcesProvider,
  Template: SdkTemplate,
): Promise<void> {
  const handlers = buildResourcesHandler({ provider });
  // A throw here used to reject the factory, so tools/list answered 500.
  // On the old path only the resources request failed. Log and continue.
  const templates = await listedOrEmpty(
    () => (provider.listTemplates ? provider.listTemplates() : []),
    "resources_list_templates_failed",
  );
  const listed = await listedOrEmpty(
    () => (provider.list ? provider.list() : []),
    "resources_list_failed",
  );

  for (const entry of listed) {
    if (owningTemplate(entry.uri, templates, Template) !== undefined) continue;
    mcp.registerResource(
      entry.name,
      entry.uri,
      resourceMeta(dropRefusedFields(entry)),
      async (uri) => asReadResult(await handlers.onRead({ params: { uri: uri.href } })),
    );
  }

  for (const template of templates) {
    mcp.registerResource(
      template.name,
      new Template(template.uriTemplate, {
        list: async () => {
          const now = provider.list ? await provider.list() : [];
          const resources = now
            .filter((entry) => owningTemplate(entry.uri, templates, Template) === template)
            .map((entry) => ({
              uri: entry.uri,
              name: entry.name,
              // Omit a field the entry does not set, so the SDK keeps the
              // template's value. A set field overwrites it.
              ...resourceMeta(dropRefusedFields(entry)),
            }));
          return { resources };
        },
      }),
      resourceMeta(dropRefusedFields(template)),
      async (uri) => asReadResult(await handlers.onRead({ params: { uri: uri.href } })),
    );
  }
}

async function listedOrEmpty<T>(
  load: () => Promise<readonly T[]> | readonly T[],
  msg: string,
): Promise<T[]> {
  try {
    return [...(await load())];
  } catch (err) {
    warn(msg, { message: err instanceof Error ? err.message : String(err) });
    return [];
  }
}

function owningTemplate(
  uri: string,
  templates: readonly KitTemplate[],
  Template: SdkTemplate,
): KitTemplate | undefined {
  return templates.find(
    (template) =>
      new Template(template.uriTemplate, { list: undefined }).uriTemplate.match(uri) !== null,
  );
}

function asReadResult(result: {
  contents: { uri: string; mimeType?: string; text?: string; blob?: string }[];
}): ReadResourceResult {
  return {
    contents: result.contents.map((item) =>
      item.blob !== undefined
        ? {
            uri: item.uri,
            blob: item.blob,
            ...(item.mimeType !== undefined ? { mimeType: item.mimeType } : {}),
          }
        : {
            uri: item.uri,
            text: item.text ?? "",
            ...(item.mimeType !== undefined ? { mimeType: item.mimeType } : {}),
          },
    ),
  };
}

function resourceMeta(entry: {
  description?: string;
  mimeType?: string;
  title?: string;
  icons?: Icon[];
  annotations?: ResourceAnnotations;
  size?: number;
}): {
  description?: string;
  mimeType?: string;
  title?: string;
  icons?: Icon[];
  annotations?: ResourceAnnotations;
  size?: number;
} {
  return {
    ...(entry.description !== undefined ? { description: entry.description } : {}),
    ...(entry.mimeType !== undefined ? { mimeType: entry.mimeType } : {}),
    ...(entry.title !== undefined ? { title: entry.title } : {}),
    ...(entry.icons !== undefined ? { icons: entry.icons } : {}),
    ...(entry.annotations !== undefined ? { annotations: entry.annotations } : {}),
    ...(entry.size !== undefined ? { size: entry.size } : {}),
  };
}
