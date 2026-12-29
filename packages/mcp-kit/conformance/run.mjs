/**
 * Runs the official MCP conformance suite (@modelcontextprotocol/conformance)
 * against this kit, on both protocol versions.
 *
 *   node run.mjs                      the kit's fixture server
 *   node run.mjs --app <dist/cli.js>  a built app, on the scenarios any server can pass
 *
 * The suite cannot send a token and kit servers require one, so a small proxy
 * adds it, as a gateway would. Every other header passes through untouched.
 */

import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const suite = path.join(
  path.dirname(
    createRequire(import.meta.url).resolve("@modelcontextprotocol/conformance/package.json"),
  ),
  "dist/index.js",
);
const TOKEN = "conformance-only";
const VERSIONS = ["2025-11-25", "2026-07-28"];

const SKILLS = [
  "sep-2640-skills-directory",
  "sep-2640-skills-enumeration",
  "sep-2640-skills-manifest",
];
/** Scenarios that need no fixture tool, so a real app can be held to them. */
const APP = {
  "2025-11-25": [
    "server-initialize",
    "ping",
    "tools-list",
    "resources-list",
    "dns-rebinding-protection",
  ],
  "2026-07-28": [
    "tools-list",
    "resources-list",
    "sep-2164-resource-not-found",
    "dns-rebinding-protection",
    "http-header-validation",
  ],
};

const appFlag = process.argv.indexOf("--app");
const app = appFlag === -1 ? undefined : path.resolve(process.argv[appFlag + 1] ?? "");

async function freePort() {
  const probe = http.createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

const port = await freePort();
const server = spawn(
  process.execPath,
  app ? [app, "mcp", "--http"] : [path.join(here, "server.mjs")],
  {
    env: {
      ...process.env,
      MCP_HTTP_PORT: String(port),
      MCP_HTTP_BIND: "127.0.0.1",
      MCP_HTTP_TOKEN: TOKEN,
    },
    stdio: ["ignore", "ignore", "pipe"],
  },
);
let serverLog = "";
server.stderr.on("data", (chunk) => {
  serverLog += chunk;
});

const proxy = http.createServer((req, res) => {
  const upstream = http.request(
    {
      host: "127.0.0.1",
      port,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, authorization: `Bearer ${TOKEN}` },
    },
    (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(res);
    },
  );
  upstream.on("error", () => res.destroy());
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
});

async function serving() {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`the server did not start:\n${serverLog}`);
}

function conformance(args) {
  return new Promise((resolve) => {
    let output = "";
    const child = spawn(process.execPath, [suite, "server", ...args]);
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      output += chunk;
    });
    child.on("close", (code) => resolve({ code, output }));
  });
}

/** Needs a tool that asks for more input, which the kit has no way to write. */
const KNOWN_HOLLOW = new Set(["sep-2322-ignore-unexpected-params"]);

/**
 * Checks that passed because the tool they called is missing. "Unknown tool" is
 * itself a text reply marked as an error, so some scenarios accept it.
 */
function hollowPasses(dir) {
  return checksIn(dir)
    .filter((c) => c.status === "SUCCESS" && !KNOWN_HOLLOW.has(c.id))
    .filter((c) => JSON.stringify(c.details ?? {}).includes("Unknown tool name"))
    .map((c) => c.id);
}

function checksIn(dir) {
  return readdirSync(dir).flatMap((run) =>
    JSON.parse(readFileSync(path.join(dir, run, "checks.json"), "utf8")),
  );
}

const results = mkdtempSync(path.join(tmpdir(), "mcp-conformance-"));
let failed = false;

async function check(label, args, { mustRun = false } = {}) {
  const dir = path.join(results, label.replaceAll(" ", "-"));
  const { code, output } = await conformance(["--url", url, "-o", dir, ...args]);
  const checks = checksIn(dir);
  const passed = checks.filter(
    (c) => c.status === "SUCCESS" && c.id !== "wire-schema-valid",
  ).length;
  const problems = [];
  if (code !== 0) problems.push(`exit ${code}`);
  const hollow = hollowPasses(dir);
  if (hollow.length > 0) problems.push(`passed on an unknown-tool error: ${hollow.join(", ")}`);
  // A skipped scenario exits 0. Where a skip means a broken server, say so.
  if (mustRun && passed === 0) problems.push("every check was skipped");
  if (problems.length === 0) {
    console.log(`ok    ${label}: ${passed} checks passed`);
    return;
  }
  failed = true;
  console.log(`FAIL  ${label}: ${problems.join("; ")}\n${output}`);
}

let url = "";
try {
  await serving();
  await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  url = `http://localhost:${proxy.address().port}/mcp`;
  for (const version of VERSIONS) {
    if (app) {
      for (const scenario of APP[version]) {
        await check(`${version} ${scenario}`, ["--scenario", scenario, "--spec-version", version], {
          mustRun: true,
        });
      }
    } else {
      await check(`${version} requirements`, [
        "--requirements",
        version,
        "--expected-failures",
        path.join(here, `baseline-${version}.yml`),
      ]);
    }
  }
  if (!app) {
    for (const scenario of SKILLS)
      await check(scenario, ["--scenario", scenario], { mustRun: true });
  }
} finally {
  proxy.close();
  proxy.closeAllConnections();
  server.kill();
  rmSync(results, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
