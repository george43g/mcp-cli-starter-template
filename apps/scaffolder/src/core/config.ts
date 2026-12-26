/**
 * Config — the IoC root holding every setting the scaffolder might ask about.
 *
 * Migrations read `ctx.config.global.repoName` (etc.); the leaf's `get()` may
 * pause to prompt the user via inquirer if the value hasn't been set yet.
 *
 * The shape is intentionally hand-rolled (not Proxy magic) so a migration
 * author can ⌘-click into `Config` and see exactly which settings exist.
 *
 * Adding a new setting: drop a `configLeaf<T>({ ... })(this)` into the
 * appropriate group (e.g. `this.global.X = configLeaf<...>(...)`). The
 * `(this)` invocation hands the new leaf the Config root so its `skipIf`
 * predicate can call `.peek()` on sibling leaves.
 */

import { input, select } from "@inquirer/prompts";
import { type ConfigLeaf, configLeaf } from "./config-leaf.js";
import type { ApplyMode } from "./migration.js";

export type { ApplyMode };
export type PackageManager = "pnpm" | "npm" | "bun";
/** `hosted` is planned; init refuses it until mcp-kit can run behind a gateway. */
export type McpMode = "none" | "stdio";
/** What the tool is written in. `both` is two tools: `<name>` and `<name>-rs`. */
export type ToolLanguage = "ts" | "rust" | "both";
export type ScaffoldKind = "tool" | "repo-agent" | "role-agent";

/**
 * Names an app cannot take because a generated repo already has a workspace
 * (`apps/rust-accel`, `packages/<x>`) or a registry dependency with that
 * unscoped name. The forced `-mcp` suffix used to make every one of these
 * unreachable; with the name taken verbatim, `--name tsconfig` would produce
 * two workspaces called `@scope/tsconfig`, and `--name robustness` under the
 * default scope an app named after the package it depends on.
 */
const RESERVED_APP_NAMES: ReadonlySet<string> = new Set([
  "rust-accel",
  "shared-types",
  "tsconfig",
  "vitest-config",
  "biome-config",
  "build-config",
  "robustness",
  "cli-kit",
  "tui-kit",
  "secret-store",
  "mcp-kit",
]);

/**
 * The tool/app name is used VERBATIM: `foo` → apps/foo/, bin `foo`;
 * `foo-mcp` → apps/foo-mcp/, bin `foo-mcp`. Nothing is appended or stripped.
 */
export function assertValidRepoName(value: string): void {
  if (!/^[a-z][a-z0-9-]*$/.test(value)) {
    throw new Error(`Invalid repoName "${value}" — must be kebab-case`);
  }
  if (RESERVED_APP_NAMES.has(value)) {
    throw new Error(
      `repoName "${value}" collides with a workspace or package every generated repo already has — pick another name.`,
    );
  }
}

export class Config {
  global: {
    /** Whether we're scaffolding a fresh repo or applying to an existing one. */
    mode: ConfigLeaf<ApplyMode>;
    /** Target tool name (kebab-case). Only asked in mode='new'. */
    repoName: ConfigLeaf<string>;
    /** Npm scope (with leading @) for the generated packages. */
    scope: ConfigLeaf<string>;
    /** Package manager to use. */
    packageManager: ConfigLeaf<PackageManager>;
    /** Set up as a Turborepo monorepo, vs flat single-package layout. */
    monorepo: ConfigLeaf<boolean>;
    /**
     * `tool` is today's scaffold. `repo-agent` is a fleet agent home.
     * `role-agent` is team/<role>/ inside an existing repo.
     * Set from `--kind` only; never prompted. Unset means `tool`.
     */
    kind: ConfigLeaf<ScaffoldKind>;
  };

  /**
   * Per-phase / per-feature toggles. Each group corresponds to a phase
   * directory under `src/phases/` and holds the leaves used by migrations
   * in that phase.
   */
  features: {
    /** The generated tool's server. Set by `init` only; never prompted. */
    mcp: ConfigLeaf<McpMode>;
    /** What the tool is written in. Set by `init` only; never prompted. */
    lang: ConfigLeaf<ToolLanguage>;
    /** Whether to include the Ink/React TUI in the generated scaffold. */
    tui: ConfigLeaf<boolean>;
    /** Whether to wire up the Streamable HTTP transport. */
    http: ConfigLeaf<boolean>;
    /** Whether to include the optional Rust acceleration crate. */
    rustAccel: ConfigLeaf<boolean>;
    /** Whether to enable semantic-release (workflow ships disabled by default). */
    semanticRelease: ConfigLeaf<boolean>;
  };

  /** Settings for 08-app/m2-cli-artifacts (standalone usage(1) pipeline). */
  cliArtifacts: {
    /** Bin name the usage(1) spec + completions target (the command users type). */
    bin: ConfigLeaf<string>;
    /** Repo-relative directory that receives the artifacts pipeline. */
    dir: ConfigLeaf<string>;
  };

  constructor() {
    this.global = {
      mode: configLeaf<ApplyMode>({
        ask: async () =>
          select({
            message: "Scaffold a fresh starter or apply rules to an existing repo?",
            choices: [
              { name: "Fresh scaffold (new directory)", value: "new" as const },
              { name: "Apply rules to existing repo", value: "existing" as const },
            ],
            default: "new",
          }),
      })(this),

      repoName: configLeaf<string>({
        ask: async () =>
          input({
            message:
              "Tool name (kebab-case, used as given — 'wm-stack' → apps/wm-stack, bin wm-stack)?",
            validate: (v) => {
              try {
                assertValidRepoName(v);
                return true;
              } catch (err) {
                return (err as Error).message;
              }
            },
          }),
        skipIf: (c) => c.global.mode.peek() === "existing",
        validate: assertValidRepoName,
      })(this),

      scope: configLeaf<string>({
        ask: async () =>
          input({
            message: "Npm scope (with @) — leave empty for unscoped?",
            default: "@george43g",
          }),
      })(this),

      packageManager: configLeaf<PackageManager>({
        ask: async () =>
          select({
            message: "Package manager?",
            choices: [
              { name: "pnpm (recommended)", value: "pnpm" as const },
              { name: "npm", value: "npm" as const },
              { name: "bun", value: "bun" as const },
            ],
            default: "pnpm",
          }),
      })(this),

      monorepo: configLeaf<boolean>({
        ask: async () =>
          select({
            message: "Set up as a Turborepo monorepo (apps/* + packages/*)?",
            choices: [
              { name: "Yes — monorepo (recommended for shared infra)", value: true },
              { name: "No — single package", value: false },
            ],
            default: true,
          }),
        skipIf: (c) => c.global.mode.peek() === "existing",
      })(this),

      kind: configLeaf<ScaffoldKind>({
        ask: async () => "tool",
        validate: (value) => {
          if (value !== "tool" && value !== "repo-agent" && value !== "role-agent") {
            throw new Error(`Invalid --kind "${value}". Expected tool, repo-agent, or role-agent.`);
          }
        },
      })(this),
    };

    this.features = {
      mcp: configLeaf<McpMode>({ ask: async () => "none" })(this),

      lang: configLeaf<ToolLanguage>({ ask: async () => "ts" })(this),

      tui: configLeaf<boolean>({
        ask: async () =>
          select({
            message: "Include the Ink/React TUI surface?",
            choices: [
              { name: "Yes — full demo TUI with vim keys + dev stats", value: true },
              { name: "No — drop the TUI", value: false },
            ],
            default: true,
          }),
      })(this),

      http: configLeaf<boolean>({
        ask: async () =>
          select({
            message: "Wire up Streamable HTTP transport (in addition to stdio)?",
            choices: [
              { name: "Yes — both transports (`--http` flag flips between)", value: true },
              { name: "No — stdio only", value: false },
            ],
            default: true,
          }),
      })(this),

      rustAccel: configLeaf<boolean>({
        ask: async () =>
          select({
            message: "Include the optional Rust acceleration crate (apps/rust-accel)?",
            choices: [
              { name: "Yes — napi-rs v3 stub with drift-check", value: true },
              { name: "No — TS only", value: false },
            ],
            default: true,
          }),
      })(this),

      semanticRelease: configLeaf<boolean>({
        ask: async () =>
          select({
            message:
              "Enable semantic-release workflow (ships disabled by default — you toggle it on)?",
            choices: [
              { name: "Yes — include the workflow + .releaserc.json", value: true },
              { name: "No — skip release infra", value: false },
            ],
            default: true,
          }),
      })(this),
    };

    this.cliArtifacts = {
      bin: configLeaf<string>({
        ask: async () => {
          const suggested = this.global.repoName.peek();
          return input({
            message: "CLI bin name for usage(1) artifacts (the command users type)?",
            ...(suggested === undefined ? {} : { default: suggested }),
            validate: (v) =>
              /^[a-z][a-z0-9-]*$/.test(v) || "kebab-case lowercase, starts with letter",
          });
        },
      })(this),

      dir: configLeaf<string>({
        ask: async () =>
          input({
            message: "Directory for the CLI artifacts pipeline (repo-relative)?",
            default: ".",
          }),
      })(this),
    };
  }
}
