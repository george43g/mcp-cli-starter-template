/**
 * Streamable HTTP transport.
 *
 * Lifted from Gmail-MCP-Server/src/server/http.ts with the bearer token made
 * caller-supplied: pass `token` directly, or let it read `tokenEnv`
 * (default: MCP_HTTP_TOKEN). Single-tenant by design — one server process =
 * one identity. Multi-tenant is a future enhancement; out of scope for the
 * template.
 *
 * - POST /mcp   — MCP protocol (bearer-token required)
 * - GET  /health — health snapshot (no auth; for reverse-proxy probes;
 *                 returns 503 if unhealthy)
 *
 * TLS is delegated to a reverse proxy. Default bind is 127.0.0.1.
 *
 * The bearer-token check is constant-time to prevent timing attacks.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import http from "node:http";
import { formatHealthText, snapshotHealth } from "@george43g/robustness";
import { Server as McpServer } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { McpServerFactory } from "@modelcontextprotocol/server";

type HttpServerCommon = {
  port: number;
  bind: string;
  /**
   * Bearer token, already resolved by the caller. Takes precedence over
   * `tokenEnv`.
   *
   * This exists so the app can own *where* the secret comes from (env, .env,
   * OS keychain, an external manager) without this transport growing an
   * opinion — or a dependency — on secret storage. Omit it and the env-var
   * lookup below is unchanged.
   */
  token?: string;
  /** Env var name containing the bearer token. Default: "MCP_HTTP_TOKEN". */
  tokenEnv?: string;
  getCounters: () => { toolCalls: number; recentErrors: number };
  log?: (line: string) => void;
};

export type HttpServerOptions = HttpServerCommon &
  (
    | { server: McpServer; createServer?: never; allowedOrigins?: never }
    | { createServer: McpServerFactory; server?: never; allowedOrigins?: string[] }
  );

export interface HttpServerHandle {
  close(): Promise<void>;
  port: number;
  url: string;
}

const MAX_BODY_BYTES = 4 * 1024 * 1024;

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error(`Request body exceeds ${MAX_BODY_BYTES} bytes`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve(undefined);
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${(err as Error).message}`));
      }
    });
    req.on("error", reject);
  });
}

type OriginGuard = (req: http.IncomingMessage, res: http.ServerResponse) => boolean;

export async function startHttpServer(opts: HttpServerOptions): Promise<HttpServerHandle> {
  const created = opts.createServer;
  const built = opts.server;
  if ((created == null) === (built == null)) {
    throw new Error("startHttpServer: pass exactly one of `server` or `createServer`");
  }

  const log = opts.log ?? ((line: string) => process.stderr.write(`${line}\n`));
  const tokenEnv = opts.tokenEnv ?? "MCP_HTTP_TOKEN";
  const expectedToken = opts.token ?? process.env[tokenEnv];
  if (!expectedToken || expectedToken.trim().length === 0) {
    throw new Error(
      `HTTP mode requires a non-empty bearer token: set ${tokenEnv}, or pass one ` +
        `as \`token\`. Generate one with: openssl rand -hex 32`,
    );
  }

  let validateOrigin: OriginGuard | undefined;
  let handleMcp: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
  // An open subscriptions/listen stream pins the socket. End it before
  // httpServer.close(), which otherwise waits for that connection.
  let closeFirst: (() => Promise<void>) | undefined;
  let closeAfter: (() => Promise<void>) | undefined;

  if (created) {
    const [{ createMcpHandler }, node] = await Promise.all([
      import("@modelcontextprotocol/server"),
      import("@modelcontextprotocol/node"),
    ]);
    validateOrigin = opts.allowedOrigins
      ? node.originValidation(opts.allowedOrigins)
      : node.localhostOriginValidation();
    // The SDK tells a 2025-protocol tool that its client has gone through a
    // Request's abort signal, which Node holds weakly: after a garbage
    // collection the tool never heard (20 of 20, SDK 2.5.0, Node 24.22). So
    // close that request's own server when its response closes. The 2026-07-28
    // path does not have the problem.
    const openResponse = new AsyncLocalStorage<http.ServerResponse>();
    const createServer: McpServerFactory = async (ctx) => {
      const server = await created(ctx);
      const res = ctx.era === "legacy" ? openResponse.getStore() : undefined;
      const close = () => void server.close().catch(() => {});
      if (res?.destroyed) close();
      else res?.once("close", close);
      return server;
    };
    const handler = createMcpHandler(createServer, {
      onerror: (err) => log(`http_error: ${err.message}`),
    });
    const nodeHandler = node.toNodeHandler(handler);
    handleMcp = (req, res) =>
      openResponse.run(res, () => nodeHandler(req as Parameters<typeof nodeHandler>[0], res));
    closeFirst = () => handler.close();
  } else {
    if (!built) {
      throw new Error("startHttpServer: pass exactly one of `server` or `createServer`");
    }
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });
    // The SDK's Transport interface declares optional callbacks as required
    // fields under `exactOptionalPropertyTypes`. Connect via a structural cast.
    await built.connect(transport as unknown as Parameters<McpServer["connect"]>[0]);
    handleMcp = async (req, res) => {
      let body: unknown;
      if ((req.method ?? "GET") === "POST") body = await readJsonBody(req);
      await transport.handleRequest(req, res, body);
    };
    closeAfter = () => transport.close();
  }

  const httpServer = http.createServer(async (req, res) => {
    try {
      const url = req.url ?? "/";
      const method = req.method ?? "GET";

      if (method === "GET" && (url === "/health" || url.startsWith("/health?"))) {
        const snap = snapshotHealth(opts.getCounters());
        res.writeHead(snap.status === "unhealthy" ? 503 : 200, {
          "content-type": "text/plain; charset=utf-8",
        });
        res.end(formatHealthText(snap));
        return;
      }

      if (!url.startsWith("/mcp")) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Not found. Use POST /mcp for MCP requests, GET /health for status.");
        return;
      }

      if (validateOrigin && !validateOrigin(req, res)) return;

      const authHeader = (req.headers.authorization ?? "").trim();
      const provided = authHeader.startsWith("Bearer ")
        ? authHeader.slice("Bearer ".length).trim()
        : "";
      if (!provided || !timingSafeEqual(provided, expectedToken)) {
        res.writeHead(401, {
          "content-type": "text/plain; charset=utf-8",
          "www-authenticate": 'Bearer realm="mcp"',
        });
        res.end("Unauthorized. Provide an Authorization: Bearer <token> header.");
        return;
      }

      await handleMcp(req, res);
    } catch (err) {
      const e = err as Error;
      log(`http_error: ${e.message}`);
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
        res.end(`Internal error: ${e.message}`);
      } else {
        try {
          res.end();
        } catch {
          // swallow
        }
      }
    }
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    httpServer.once("error", rejectListen);
    httpServer.listen(opts.port, opts.bind, () => {
      httpServer.off("error", rejectListen);
      resolveListen();
    });
  });

  const addr = httpServer.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : opts.port;
  const url = `http://${opts.bind}:${actualPort}`;
  log(`MCP HTTP listening on ${url}`);
  log(`  POST ${url}/mcp     — MCP Streamable HTTP (Authorization: Bearer required)`);
  log(`  GET  ${url}/health  — health snapshot (no auth)`);

  return {
    port: actualPort,
    url,
    async close() {
      if (closeFirst) await closeFirst();
      await new Promise<void>((resolveClose) => httpServer.close(() => resolveClose()));
      if (closeAfter) await closeAfter();
    },
  };
}
