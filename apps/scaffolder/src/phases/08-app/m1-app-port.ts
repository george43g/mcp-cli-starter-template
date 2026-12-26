/**
 * 08-app/m1-app-port — port the apps/example-repo-mcp/ tool itself.
 *
 * This is the biggest migration in the scaffolder: it lays down the entire
 * user-facing app — src/ (cli, index, dispatcher, tools/, tui/, commands/),
 * scripts/ (mcp-dev-proxy, stress-{mcp,tui}, screenshots/*.tape),
 * tests/ (integration), .env.example, .usage.kdl, generated CLI artifacts,
 * README.md, plus all config files (package.json, tsconfig.json,
 * vite.config.ts, vitest.config.ts).
 *
 * Every file ships in lib/ with `example-repo` and `@george43g` placeholders
 * intact; portPackage substitutes them at write time based on the user's
 * answers (config.global.repoName + config.global.scope).
 */

import {
  bootstrapsBareTree,
  createOnlyOnBareTree,
  Migration,
  type MigrationContext,
  type MigrationResult,
  type RetrofitIntent,
} from "../../core/migration.js";
import { portPackage } from "../../core/package-port.js";
import { isCliOnly } from "../../core/shape.js";
import { requireRepoName } from "../../core/target-inspection.js";

export default class AppPortMigration extends Migration {
  readonly id = "08-app/m1-app-port";
  readonly title = "Port apps/example-repo-mcp/ (the user-facing tool)";
  // "both" so the migration runs in both `init` (fresh scaffold) and `add`
  // (append a second MCP app to an existing monorepo). The `apply()` body
  // adds an explicit collision guard for the "add" path so we never clobber
  // an existing apps/<name>/ when the user types the wrong name.
  readonly appliesTo = "both" as const;

  // Skip in `apply` (existing-repo) mode: porting the whole canonical app
  // would overwrite the user's actual src/. The retrofitIntent below is what
  // gets shown instead. Init + add both go through `apply()`, and so does a
  // `--existing-strategy full` run on a tree with no package.json — there is
  // no src/ to overwrite, and the port runs create-only.
  override async shouldRun(ctx: MigrationContext): Promise<boolean> {
    // Phase 08-cli-app writes the tool instead.
    if (isCliOnly(ctx)) return false;
    return ctx.mode !== "existing" || bootstrapsBareTree(ctx);
  }

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const name = requireRepoName(ctx.config);
    // Verbatim: the app's directory is its name, with nothing appended.
    const pkgDir = `apps/${name}`;
    if (ctx.mode === "add" && ctx.fs.exists(pkgDir)) {
      return {
        status: "failed",
        notes: [
          `${pkgDir} already exists — refusing to clobber. Pick a different --name or remove the dir first.`,
        ],
        error: new Error(`Refusing to overwrite existing ${pkgDir} in add mode`),
      };
    }
    return createOnlyOnBareTree(ctx, (c) =>
      portPackage(c, {
        pkgDir,
        libPrefix: "08-app/lib/",
        // `add` appends to the solution, so a second app is built by `tsc -b`
        // too rather than sitting outside every type-check.
        rootReferences: [`./${pkgDir}`],
      }),
    );
  }

  override retrofitIntent(ctx: MigrationContext): RetrofitIntent | undefined {
    if (isCliOnly(ctx)) return undefined;
    const name = requireRepoName(ctx.config);
    const scope = ctx.config.global.scope.peek() ?? "@your-scope";
    return {
      summary: "Lay down the canonical apps/<name>/ tree (src/, scripts/, tests/, configs).",
      rationale:
        "appliesTo=new — porting the whole app overwrites src/index.ts, src/cli.ts, src/dispatcher.ts, the tool registry, the TUI, the stress harness, package.json, vite/vitest configs, .env.example, README, .usage.kdl, etc. An existing repo almost certainly has its own MCP server layout; the safer path is to lift the load-bearing patterns into the existing source.",
      manualSteps: [
        "Apply the 6 dispatcher invariants from skills/mcp-starter-architect/SKILL.md to your dispatcher: withTimeout + perf() + noteActivity() + wrapToolError + AbortSignal + no post-stdio console.log.",
        "Wire @" +
          scope.replace(/^@/, "") +
          "/robustness installShutdownHandlers + installWatchdog + setLogFilePrefix + logStartup into your MCP entry.",
        "Adopt @" +
          scope.replace(/^@/, "") +
          "/mcp-kit: buildDispatcher + sanitize + wrapUntrusted + toMcpTools.",
        "Collapse to a single bin per app — index/cli/tui sharing a dispatcher (Vite library mode, 3 entries, shebang banner).",
        "Port scripts/stress-mcp.ts (18 lifecycle assertions) and run it in CI.",
      ],
      prompt:
        `Retrofit my existing MCP server to match the architecture of ` +
        `https://github.com/george43g/mcp-cli-starter-template/tree/main/apps/example-repo-mcp ` +
        `(the canonical app inside the scaffolder repo). The full pattern is documented in ` +
        `skills/mcp-starter-architect/SKILL.md — particularly the "6 dispatcher invariants" ` +
        `section and phase 08-app. Do NOT overwrite my src/ wholesale; instead, do these in ` +
        `order on a feature branch:\n` +
        `\n` +
        `1. Read skills/mcp-starter-architect/SKILL.md if available in the workspace, or fetch ` +
        `the file from the template repo at the URL above.\n` +
        `2. Audit my dispatcher (the function that routes JSON-RPC tool calls to handlers). ` +
        `It MUST: (a) wrap every handler in withTimeout from @${scope.replace(/^@/, "")}/robustness, ` +
        `(b) call noteActivity() to feed the idle watchdog, (c) emit a perf() span per dispatch, ` +
        `(d) wrap errors with actionable hints and the tool name, (e) honor AbortSignal in ` +
        `long-running loops, (f) NEVER use console.log after stdio transport connects.\n` +
        `3. Wire installShutdownHandlers() + installWatchdog() + setLogFilePrefix(slug) + ` +
        `logStartup() into my MCP entry point. Replace every post-connect \`console.*\` with ` +
        `the logger from @${scope.replace(/^@/, "")}/robustness.\n` +
        `4. Apply sanitize() and wrapUntrusted() (from @${scope.replace(/^@/, "")}/mcp-kit) to ` +
        `EVERY surface that emits user-controlled content into a tool response — this is the ` +
        `prompt-injection defense layer.\n` +
        `5. If I have separate \`${name}-mcp\` / \`${name}-cli\` / \`${name}-tui\` binaries, ` +
        `collapse them to ONE bin with subcommands sharing a dispatcher. Build with Vite library ` +
        `mode, 3 entries (index/cli/tui), shebang banner via rollup-plugin-banner.\n` +
        `6. Port the 18-assertion stress harness from \`apps/example-repo-mcp/scripts/stress-mcp.ts\` ` +
        `(handshake, health, parallel, unknown-tool, malformed-input, timeout, SIGTERM, ` +
        `RSS-watchdog, HTTP) into my repo and run it in CI.\n` +
        `\n` +
        `After each phase, run my existing test suite. Do not move on if anything regresses. ` +
        `Summarize what changed and what I should manually verify.`,
    };
  }
}
