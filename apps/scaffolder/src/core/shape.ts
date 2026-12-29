/**
 * shape: whether a generated repo has an MCP server, what a CLI-only repo
 * leaves out or says differently, and which language its CLI is written in.
 *
 * A CLI-only repo is the default `init` output. Its app and its own docs come
 * from `phases/08-cli-app/lib/`; everything else is the same template a repo
 * with a server gets. This file lists the differences, and `portPackage`
 * applies them, so no migration has to know which files mention MCP.
 */

import { TEMPLATES } from "../generated/templates.js";
import type { McpMode, ToolLanguage } from "./config.js";
import type { MigrationContext } from "./migration.js";
import { isRepoAgent, isRoleAgent } from "./scaffold-kind.js";
import { substitute, type TemplateVars } from "./templating.js";

/** Root files written only for a CLI-only repo; each replaces its namesake elsewhere. */
export const CLI_REPO_PREFIX = "08-cli-app/lib/repo/";
export const CLI_APP_PREFIX = "08-cli-app/lib/app/";
export const CLI_RUST_APP_PREFIX = "08-cli-app/lib/app-rs/";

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

/** What the CLI is written in. A repo with a server has a TypeScript app. */
export function languageOf(ctx: MigrationContext): ToolLanguage {
  if (!isCliOnly(ctx)) return "ts";
  return ctx.config.features.lang.peek() ?? ctx.target.cliLanguage ?? "ts";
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

/** npm releases and TypeScript checks: a repo whose only app is a crate has neither. */
const TYPESCRIPT_ONLY: ReadonlySet<string> = new Set([
  ".github/workflows/release-tokens.yml",
  ".github/workflows/release.yml",
  ".npmignore",
  ".releaserc.json",
  "docs/RELEASE.md",
  "docs/internals/release.mdx",
  "scripts/check-release-tokens.mjs",
  "scripts/check-test-projects.mjs",
  "scripts/lib/release-tokens.mjs",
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
    [
      "      - name: Setup Rust\n        uses: dtolnay/rust-toolchain@d915a31d3cb64096b97269d1c7dd6373c82e7d31 # v1\n        with:\n          toolchain: stable\n\n",
      "",
    ],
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

/** The same, for a repo with no TypeScript app. */
const REWORDED_FOR_RUST: typeof REWORDED = {
  ".github/ISSUE_TEMPLATE/bug.md": [["- Node:\n", ""]],
  ".github/PULL_REQUEST_TEMPLATE.md": [
    ["(lint + typecheck + test + build)", "(lint + test + build)"],
  ],
};

/** The same, for a TypeScript app with a Rust one beside it: `verify` calls cargo. */
const REWORDED_FOR_BOTH: typeof REWORDED = {
  ".github/workflows/release.yml": [
    [
      "      - name: Verify (lint + typecheck",
      "      - name: Install the Rust version mise.toml pins\n        uses: jdx/mise-action@c2a87611a18de5b3828c5652fe268e992400cb5c # v4.3.0\n\n" +
        "      - name: Verify (lint + typecheck",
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
export function forCliOnly(
  path: string,
  content: string,
  vars: TemplateVars,
  language: ToolLanguage = "ts",
): string | undefined {
  if (SERVER_ONLY.has(path) || cliOnlyPaths(vars).has(path)) return undefined;
  if (language === "rust" && TYPESCRIPT_ONLY.has(path)) return undefined;
  const phrases = [
    ...(REWORDED[path] ?? []),
    ...((language === "rust" && REWORDED_FOR_RUST[path]) || []),
    ...((language === "both" && REWORDED_FOR_BOTH[path]) || []),
  ];
  return replacePhrases(path, content, phrases);
}

const MISE_STEP = "        uses: jdx/mise-action@v4\n\n";
const CI_VERIFY = "      - name: Verify (lint, docs, typecheck, test, build)\n";
const CI_FULL_HISTORY =
  "        with:\n          # The build stamp counts commits; a shallow clone gives a wrong count.\n" +
  "          fetch-depth: 0\n";
const CI_PACK = '        run: pnpm --filter "./apps/*" exec npm pack --dry-run\n';

/**
 * `08-cli-app/lib/repo/` is written for a TypeScript CLI. Markdown says the
 * rest in `<!-- if:rust -->` blocks; these two files cannot hold a comment
 * like that, so their differences are here.
 */
export function forLanguage(
  path: string,
  content: string,
  language: ToolLanguage,
  name: string,
): string {
  if (language === "ts") return content;
  if (path === "docs/docs.json" && language === "rust") {
    return replacePhrases(path, content, [[', "internals/release"', ""]]);
  }
  if (path !== ".github/workflows/ci.yml") return content;
  return replacePhrases(path, content, [
    [`      - name: Install usage(1) via mise\n${MISE_STEP}`, ""],
    [
      CI_VERIFY,
      `      - name: Install the Rust and usage(1) versions mise.toml pins\n${MISE_STEP}` +
        "      - name: Cargo.lock matches Cargo.toml\n        run: cargo tree --locked > /dev/null\n\n" +
        (language === "rust" ? CI_VERIFY.replace("typecheck, ", "") : CI_VERIFY),
    ],
    ...(language === "rust"
      ? ([
          [`\n      - name: Every app packs\n${CI_PACK}`, ""],
          [CI_FULL_HISTORY, ""],
        ] as const)
      : ([
          [
            `Every app packs\n${CI_PACK}`,
            `The npm package packs\n${CI_PACK.replace("./apps/*", `./apps/${name}`)}`,
          ],
        ] as const)),
  ]);
}

/** Repo-relative paths phase 08-cli-app writes outside the app's own folder. */
function cliOnlyPaths(vars: TemplateVars): Set<string> {
  const paths = new Set<string>();
  for (const key of Object.keys(TEMPLATES)) {
    if (key.startsWith(CLI_REPO_PREFIX)) {
      paths.add(substitute(key.slice(CLI_REPO_PREFIX.length), vars));
    } else if (key.startsWith(`${CLI_APP_PREFIX}skills/`)) {
      // The Rust CLI's skill has this path too, or `<name>-rs`, which no template has.
      paths.add(substitute(key.slice(CLI_APP_PREFIX.length), vars));
    }
  }
  return paths;
}

const SHAPE_HELP = "Use --mcp none (the default: a CLI and its skill) or --mcp stdio.";

const CARGO_FOLDERS: ReadonlySet<string> = new Set(["build", "deps", "examples", "incremental"]);

/** What an app with a server includes whatever the flags say. */
export function keptSurfaces(opts: { tui?: unknown; http?: unknown }): string[] {
  const seeDocs = 'To remove it, see "Removing surfaces" in docs/ARCHITECTURE.md.';
  return [
    ...(opts.tui === false
      ? [`--no-tui has no effect yet: an app with a server always has its TUI. ${seeDocs}`]
      : []),
    ...(opts.http === false
      ? [`--no-http has no effect: an app with a server always has HTTP mode. ${seeDocs}`]
      : []),
  ];
}

/**
 * Check `init`'s --mcp, --tui, --http and --lang and return the shape. Throws before anything is
 * written. `notes` are for the user: what they asked for and will not get.
 */
export function resolveShape(opts: {
  mcp?: unknown;
  tui?: unknown;
  http?: unknown;
  kind?: unknown;
  lang?: unknown;
  name?: unknown;
}): {
  mcp: McpMode | undefined;
  lang: ToolLanguage | undefined;
  notes: string[];
} {
  if (opts.kind !== undefined && opts.kind !== "tool") {
    if (opts.lang !== undefined) {
      throw new Error(`--lang applies to --kind tool, not --kind ${String(opts.kind)}.`);
    }
    if (opts.mcp !== undefined || opts.tui === true) {
      throw new Error(`--mcp and --tui apply to --kind tool, not --kind ${String(opts.kind)}.`);
    }
    return { mcp: undefined, lang: undefined, notes: [] };
  }
  const lang = opts.lang ?? "ts";
  if (lang !== "ts" && lang !== "rust" && lang !== "both") {
    throw new Error(
      `Invalid --lang "${String(lang)}". Use ts (the default), rust, or both ` +
        "(a TypeScript CLI <name> and a Rust CLI <name>-rs).",
    );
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
  if (lang !== "ts" && (mcp === "stdio" || opts.tui === true)) {
    throw new Error(
      `--mcp stdio and --tui need --lang ts for now: the server kit is TypeScript. ` +
        `Run init with --lang ${lang} alone, then \`mcp-scaffold add-mcp-app <server-name>\` ` +
        "in the new repo to add a server beside the CLI.",
    );
  }
  if (lang === "rust" && CARGO_FOLDERS.has(String(opts.name))) {
    throw new Error(
      `Cargo refuses a program called "${String(opts.name)}": it uses that folder name in ` +
        "target/. Pick another --name.",
    );
  }
  if (mcp === "none" && opts.tui === true) {
    throw new Error(
      "--tui needs --mcp stdio for now: only the app with a server has a TUI. " +
        "Pass both, or drop --tui.",
    );
  }
  const notes: string[] = [];
  if (mcp === "stdio") {
    if (opts.tui === undefined) {
      notes.push(
        "The --mcp stdio app still includes its TUI; leaving it out is not built yet. " +
          'To remove it, see "Removing surfaces" in docs/ARCHITECTURE.md.',
      );
    }
    notes.push(...keptSurfaces(opts));
  }
  return { mcp, lang, notes };
}
