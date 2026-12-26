/**
 * What a repo with no MCP app needs when it gains its first one.
 *
 * A CLI-only repo has no `.mcp.json`, no stdout check, no stress script and
 * none of the MCP dependency pins. `add-mcp-app` stamps an app that relies on
 * all of them, so they arrive with it. Create-only: a file, script or pin that
 * is already there is kept.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { FsHelper } from "../core/fs.js";
import type { ShellHelper } from "../core/shell.js";
import { TEMPLATES } from "../generated/templates.js";
import { SERVER_OVERRIDES, SERVER_SCRIPTS } from "../phases/01-bootstrap/m4-monorepo.js";
import { SERVER_IGNORES } from "../phases/02-toolchain/m4-gitignore.js";

const DOCS_PREFIX = "10-docs-readme/lib/";
const SCRIPTS = [
  "scripts/check-stdout-purity.mjs",
  "scripts/for-each-mcp-app.mjs",
  "scripts/lib/mcp-apps.mjs",
  "scripts/mcp-apps.mjs",
] as const;
const DOCS_URL = "https://github.com/george43g/mcp-cli-starter-template/blob/main/docs";

interface RootManifest {
  scripts?: Record<string, string>;
  pnpm?: { overrides?: Record<string, string> } & Record<string, unknown>;
}

/** Existing keys win. */
function withMissing(
  current: Record<string, string> | undefined,
  additions: Readonly<Record<string, string>>,
): Record<string, string> {
  return {
    ...current,
    ...Object.fromEntries(Object.entries(additions).filter(([key]) => !(key in (current ?? {})))),
  };
}

export async function addFirstServerFiles(fs: FsHelper): Promise<string[]> {
  const notes: string[] = [];
  for (const path of SCRIPTS) {
    const content = TEMPLATES[`${DOCS_PREFIX}${path}`];
    if (content === undefined) throw new Error(`Missing template ${path}; run build:templates.`);
    if (fs.exists(path)) continue;
    await fs.writeIfChanged(path, content);
    notes.push(`wrote ${path}`);
  }

  if (!fs.exists(".mcp.json")) {
    await fs.writeIfChanged(".mcp.json", `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`);
  }

  const raw = await fs.read("package.json");
  if (raw !== undefined) {
    const pkg = JSON.parse(raw) as RootManifest;
    pkg.scripts = withMissing(pkg.scripts, SERVER_SCRIPTS);
    const verify = pkg.scripts.verify;
    if (verify !== undefined && !verify.includes("check:stdout-purity")) {
      pkg.scripts.verify = `pnpm check:stdout-purity && ${verify}`;
    }
    pkg.pnpm = {
      ...pkg.pnpm,
      overrides: withMissing(pkg.pnpm?.overrides, SERVER_OVERRIDES),
    };
    const next = `${JSON.stringify(pkg, null, 2)}\n`;
    if (next !== raw) {
      await fs.writeIfChanged("package.json", next);
      notes.push("package.json: added the stress and check:stdout-purity scripts and the MCP pins");
    }
  }

  const ignore = await fs.read(".gitignore");
  if (ignore !== undefined) {
    const missing = SERVER_IGNORES.filter((block) => !ignore.includes(block.trimEnd()));
    if (missing.length > 0) {
      await fs.writeIfChanged(
        ".gitignore",
        `${ignore.trimEnd()}\n\n${missing.join("").trimEnd()}\n`,
      );
      notes.push(".gitignore: added what the server's build and stress runs leave behind");
    }
  }

  notes.push(
    "this is the repo's first MCP server. Add `pnpm stress` to .github/workflows/ci.yml, " +
      "and say in AGENTS.md that the repo now has one",
    `HTTP mode and response guardrails: ${DOCS_URL}/HTTP_MODE.md and ${DOCS_URL}/GUARDRAILS_MCP_RESPONSES.md`,
  );
  return notes;
}

/**
 * Run the repo's own Biome over what add-mcp-app wrote. Where a line breaks
 * depends on how long the app's name is, so no template is right for every
 * name, and `verify` would fail on formatting alone.
 */
export async function formatNewFiles(
  shell: ShellHelper,
  cwd: string,
  name: string,
): Promise<string | undefined> {
  const paths = [`apps/${name}`, ".mcp.json"].filter((path) => existsSync(join(cwd, path)));
  const byHand = `run \`biome format --write ${paths.join(" ")}\` before \`verify\``;
  if (!existsSync(join(cwd, "node_modules", "@biomejs", "biome"))) return byHand;
  const ran = await shell.tryRun("pnpm", ["exec", "biome", "format", "--write", ...paths], { cwd });
  return ran.exitCode === 0 ? undefined : byHand;
}
