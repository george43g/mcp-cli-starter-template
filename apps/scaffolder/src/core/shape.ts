/**
 * shape: whether a generated repo has an MCP server, and what a CLI-only repo
 * leaves out or says differently.
 *
 * A CLI-only repo is the default `init` output. Its app and its own docs come
 * from `phases/08-cli-app/lib/`; everything else is the same template a repo
 * with a server gets. This file lists the differences, and `portPackage`
 * applies them, so no migration has to know which files mention MCP.
 */

import { TEMPLATES } from "../generated/templates.js";
import type { McpMode } from "./config.js";
import type { MigrationContext } from "./migration.js";
import { isRepoAgent, isRoleAgent } from "./scaffold-kind.js";
import { substitute, type TemplateVars } from "./templating.js";

/** Root files written only for a CLI-only repo; each replaces its namesake elsewhere. */
export const CLI_REPO_PREFIX = "08-cli-app/lib/repo/";
export const CLI_APP_PREFIX = "08-cli-app/lib/app/";

/**
 * Whether this run's repo has no MCP server. `init` always sets the flag. An
 * existing repo answers from disk, or `apply` would put the MCP files back.
 * Anything else (`migrate --mode new`, `add-mcp-app`) keeps the server.
 */
export function isCliOnly(ctx: MigrationContext): boolean {
  if (isRepoAgent(ctx.config) || isRoleAgent(ctx.config)) return false;
  const asked = ctx.config.features.mcp.peek();
  if (asked !== undefined) return asked === "none";
  return ctx.mode === "existing" && ctx.target.cliOnly === true;
}

/** Template files that describe, run or check a server, a TUI or the Rust crate. */
const SERVER_ONLY: ReadonlySet<string> = new Set([
  ".codex/config.toml",
  ".cursor/mcp.json",
  ".github/workflows/screenshots.yml",
  ".mcp.json",
  "docs/GUARDRAILS_MCP_RESPONSES.md",
  "docs/HTTP_MODE.md",
  "docs/NATIVE_SCAFFOLDERS.md",
  "docs/RUST_ACCELERATION.md",
  "docs/SHARED_RUNTIME.md",
  "docs/TUI_DESIGN.md",
  "docs/internals/guardrails.mdx",
  "docs/internals/http-mode.mdx",
  "docs/internals/rust-acceleration.mdx",
  "docs/internals/tui-design.mdx",
  "docs/screenshots/.gitkeep",
  "docs/surfaces/mcp-server.mdx",
  "docs/surfaces/repl.mdx",
  "docs/surfaces/tui.mdx",
  "opencode.json",
  "scripts/check-stdout-purity.mjs",
  "scripts/for-each-mcp-app.mjs",
  "scripts/lib/mcp-apps.mjs",
  "scripts/mcp-apps.mjs",
]);

/** Files that need only a phrase changed, so they are not kept as second copies. */
const REWORDED: Readonly<Record<string, ReadonlyArray<readonly [from: string, to: string]>>> = {
  ".github/ISSUE_TEMPLATE/bug.md": [
    ["- MCP host (Claude Code / Cursor / Warp / Inspector):\n", ""],
    ["Output of <code>get_logs</code> (or NDJSON file tail)", "End of the NDJSON log file"],
  ],
  ".github/PULL_REQUEST_TEMPLATE.md": [
    ["- [ ] `pnpm stress` passes (only if dispatcher / lifecycle / transport changed)\n", ""],
    ["- [ ] Stress harness updated for any new lifecycle-affecting tool\n", ""],
  ],
  ".github/workflows/release.yml": [
    ["      - name: Setup Rust\n        uses: dtolnay/rust-toolchain@stable\n\n", ""],
  ],
  "docs/RELEASE.md": [
    ["the user-facing CLI / MCP / TUI bin (most common)", "the command-line tool (most common)"],
    [" (typically `robustness`, `mcp-kit`, etc.)", ""],
  ],
  "docs/plans/README.md": [
    ["(MCP / TUI / CLI / packages)", "(commands / skill / packages)"],
    [
      "(release shape, transport/auth, dependency majors, lifecycle)",
      "(release shape, dependency majors)",
    ],
  ],
};

/** Replace each phrase, or throw: a phrase that moved would otherwise ship unnoticed. */
export function replacePhrases(
  path: string,
  content: string,
  phrases: ReadonlyArray<readonly [from: string, to: string]>,
): string {
  let out = content;
  for (const [from, to] of phrases) {
    if (!out.includes(from)) {
      throw new Error(`CLI-only wording for ${path} no longer matches: ${JSON.stringify(from)}`);
    }
    out = out.replace(from, () => to);
  }
  return out;
}

/**
 * What a CLI-only repo gets for a shared template file: undefined to leave it
 * out (no server, or the CLI-only version is written instead), else its text.
 */
export function forCliOnly(path: string, content: string, vars: TemplateVars): string | undefined {
  if (SERVER_ONLY.has(path) || cliOnlyPaths(vars).has(path)) return undefined;
  const phrases = REWORDED[path];
  return phrases ? replacePhrases(path, content, phrases) : content;
}

/** Repo-relative paths phase 08-cli-app writes outside the app's own folder. */
function cliOnlyPaths(vars: TemplateVars): Set<string> {
  const paths = new Set<string>();
  for (const key of Object.keys(TEMPLATES)) {
    if (key.startsWith(CLI_REPO_PREFIX)) {
      paths.add(substitute(key.slice(CLI_REPO_PREFIX.length), vars));
    } else if (key.startsWith(`${CLI_APP_PREFIX}skills/`)) {
      paths.add(substitute(key.slice(CLI_APP_PREFIX.length), vars));
    }
  }
  return paths;
}

const SHAPE_HELP = "Use --mcp none (the default: a CLI and its skill) or --mcp stdio.";

/**
 * Check `init`'s --mcp and --tui and return the mode. Throws before anything is
 * written. `notes` are for the user: what they asked for and will not get.
 */
export function resolveShape(opts: { mcp?: unknown; tui?: unknown; kind?: unknown }): {
  mcp: McpMode | undefined;
  notes: string[];
} {
  if (opts.kind !== undefined && opts.kind !== "tool") {
    if (opts.mcp !== undefined || opts.tui === true) {
      throw new Error(`--mcp and --tui apply to --kind tool, not --kind ${String(opts.kind)}.`);
    }
    return { mcp: undefined, notes: [] };
  }
  const mcp = opts.mcp ?? "none";
  if (mcp === "hosted") {
    throw new Error(
      `--mcp hosted is not built yet; it waits on item http-auth-behind-gateway. ${SHAPE_HELP}`,
    );
  }
  if (mcp !== "none" && mcp !== "stdio") {
    throw new Error(`Invalid --mcp "${String(mcp)}". ${SHAPE_HELP}`);
  }
  if (mcp === "none" && opts.tui === true) {
    throw new Error(
      "--tui needs --mcp stdio for now: only the app with a server has a TUI. " +
        "Pass both, or drop --tui.",
    );
  }
  const notes =
    mcp === "stdio" && opts.tui !== true
      ? [
          "The --mcp stdio app still includes its TUI; leaving it out is not built yet. " +
            'To remove it, see "Removing surfaces" in docs/ARCHITECTURE.md.',
        ]
      : [];
  return { mcp, notes };
}
