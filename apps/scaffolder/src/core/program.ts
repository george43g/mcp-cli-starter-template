/**
 * Commander program builder.
 *
 * Subcommands:
 *   init [target]                      Fresh scaffold into <target> (default: cwd)
 *   apply [--target <dir>]             Apply migrations to an existing repo
 *   plan [--target <dir>] [--mode m]   Dry-run preview
 *   migrate <id> [--target <dir>]      Run a single migration (or one whole phase)
 *   list                               List discovered phases + migrations
 *
 * Feature flags (attached to init/apply/plan):
 *   --no-rust-accel, --no-semantic-release
 *   --no-tui and --no-http are accepted and do nothing but say so
 * Shape flags (init, and plan --mode new):
 *   --mcp none|stdio, --tui, --lang ts|rust|both
 *
 * Reverse-mapping the commander flags onto the IoC config happens in
 * `applyCmdOptsToConfig()` — extending it for new flags is the right place.
 */

import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { Command } from "commander";
import {
  assertInsideScaffoldedRepo,
  detectScope,
  hasMcpApp,
  staleCiFilterWarning,
  writePerAppAgentFiles,
} from "../commands/add-mcp-app.js";
import { ensureAppWorkspaceDeps, pnpmWorkspaceLister } from "../commands/add-mcp-app-deps.js";
import { addFirstServerFiles, formatNewFiles } from "../commands/first-server.js";
import { drawBanner } from "../ui/banner.js";
import { drawRecap } from "../ui/recap.js";
import { Config } from "./config.js";
import { makeFs } from "./fs.js";
import { makeGit } from "./git.js";
import { installDependencies } from "./install-deps.js";
import { makeLogger } from "./logger.js";
import type { ExistingStrategy } from "./migration.js";
import { type ApplyMode, type MigrationContext } from "./migration.js";
import { loadPhases, type PhaseRunResult, runPhases } from "./phase-runner.js";
import { collectIntents, renderRetrofitMarkdown } from "./retrofit.js";
import { writeRunReport } from "./run-report.js";
import {
  assertGitRepoRoot,
  assertScaffoldKind,
  isRepoAgent,
  isRoleAgent,
  tildeMemoryDir,
} from "./scaffold-kind.js";
import { keptSurfaces, resolveShape } from "./shape.js";
import { makeShell } from "./shell.js";
import { inspectTarget } from "./target-inspection.js";

/**
 * What a new repo contains. Declared before `--no-tui`: commander gives a lone
 * `--no-x` a default of true, and `init` has to tell "not said" from "yes".
 */
function addShapeFlags(cmd: Command): Command {
  return cmd
    .option(
      "--mcp <mode>",
      "none (default): a CLI and its skill, no server. stdio: also an MCP server, HTTP mode and the Rust crate",
    )
    .option("--tui", "Include the Ink/React TUI (needs --mcp stdio)")
    .option(
      "--lang <language>",
      "ts (default), rust, or both: a TypeScript CLI <name> and a Rust CLI <name>-rs",
    );
}

/** Settle the shape before anything is written; `init` always ends up with a mode. */
function applyShape(opts: Record<string, unknown>): void {
  const { mcp, lang, notes } = resolveShape(opts);
  opts.mcp = mcp;
  opts.lang = lang;
  for (const note of notes) process.stderr.write(`${note}\n`);
}

/** Common flags shared between init/apply/plan. */
function addCommonFlags(cmd: Command): Command {
  return cmd
    .option(
      "--name <name>",
      "Tool name (kebab-case), used as given: --name foo → apps/foo, bin foo",
    )
    .option("--scope <scope>", "Npm scope, with leading @", "@george43g")
    .option("--kind <kind>", "tool (default), repo-agent, or role-agent", "tool")
    .option(
      "--repo <path>",
      "Existing git repository for --kind role-agent. The home is <path>/team/<name>/",
    )
    .option(
      "--package-manager <pm>",
      "pnpm | npm | bun (fresh scaffolds require pnpm; existing repos auto-detect)",
    )
    .option("--no-tui", "No effect yet: an app with a server always has its TUI")
    .option("--no-install", "Skip the package-manager install after dependencies change")
    .option("--no-http", "No effect: an app with a server always has HTTP mode")
    .option("--no-rust-accel", "Skip the optional Rust acceleration crate")
    .option("--no-semantic-release", "Skip the semantic-release workflow")
    .option(
      "--cli-bin <name>",
      "Bin name for the standalone usage(1) artifacts pipeline (08-app/m2-cli-artifacts)",
    )
    .option(
      "--cli-dir <dir>",
      "Repo-relative directory receiving the usage(1) artifacts pipeline (default: .)",
    );
}

export function buildProgram(): Command {
  const program = new Command();
  program
    .name("mcp-scaffold")
    .description("Programmable scaffolder + migrator for mcp-cli-starter-template")
    .version("0.0.0", "-V, --version")
    .option("-v, --verbose", "Log debug-level info to stderr")
    .option("--yes", "Non-interactive: accept defaults for any unset value")
    .option("--no-banner", "Suppress the ascii banner");

  addCommonFlags(
    addShapeFlags(
      program
        .command("init [target]")
        .description("Fresh scaffold into <target> (defaults to cwd): a CLI by default"),
    ),
  ).action(async (target: string | undefined, opts) => {
    applyShape(opts);
    const globalOpts = program.opts<{ verbose?: boolean; banner?: boolean }>();
    if (globalOpts.banner !== false) drawBanner();
    if (opts.kind === "role-agent") {
      // An existing role file is the user's. init does not overwrite it.
      const repo = roleRepoFromOpts(opts, target);
      await runScaffolder("new", repo, globalOpts, opts, false, undefined, false);
      return;
    }
    const cwd = resolve(target ?? process.cwd());
    // init = fresh dir; force=true (overwrite freely is fine in an empty dir).
    await runScaffolder("new", cwd, globalOpts, opts, false, undefined, true);
  });

  addCommonFlags(
    program
      .command("apply")
      .description("Apply migrations to an existing repo")
      .option("--target <dir>", "Path to the existing repo", process.cwd())
      .option("--execute", "Actually apply (default is dry-run)")
      .option(
        "--existing-strategy <strategy>",
        "safe | full (default: safe; full opts generic repos into starter infrastructure)",
        "safe",
      )
      .option("--report-json <path>", "Write a machine-readable migration report")
      .option(
        "--force",
        "Overwrite files that diverge from the template (default: preserve user customizations)",
      ),
  ).action(async (opts) => {
    const globalOpts = program.opts<{ verbose?: boolean; banner?: boolean }>();
    if (globalOpts.banner !== false) drawBanner();
    const dryRun = !opts.execute;
    const force = opts.force === true;
    if (opts.kind === "role-agent") {
      const repo = roleRepoFromOpts(opts);
      await runScaffolder("existing", repo, globalOpts, opts, dryRun, undefined, force);
      return;
    }
    const cwd = resolve(String(opts.target));
    await runScaffolder("existing", cwd, globalOpts, opts, dryRun, undefined, force);
  });

  addCommonFlags(
    addShapeFlags(program.command("plan"))
      .description("Dry-run preview of which migrations would apply")
      .option("--target <dir>", "Path to target repo", process.cwd())
      .option("--mode <mode>", "'new' or 'existing' (default: existing)", "existing")
      .option(
        "--existing-strategy <strategy>",
        "safe | full (default: safe; full opts generic repos into starter infrastructure)",
        "safe",
      )
      .option("--report-json <path>", "Write a machine-readable migration report"),
  ).action(async (opts) => {
    const globalOpts = program.opts<{ verbose?: boolean; banner?: boolean }>();
    if (globalOpts.banner !== false) drawBanner();
    const mode = (opts.mode === "new" ? "new" : "existing") as ApplyMode;
    if (mode === "new") applyShape(opts);
    else if (opts.mcp !== undefined || opts.tui === true || opts.lang !== undefined) {
      throw new Error(
        "--mcp, --tui and --lang describe a new repo; pass --mode new to preview one.",
      );
    }
    if (opts.kind === "role-agent") {
      const repo = roleRepoFromOpts(opts);
      await runScaffolder(mode, repo, globalOpts, opts, true, undefined, false);
      return;
    }
    const cwd = resolve(String(opts.target));
    // plan = dry-run; force semantics still matter (so the preview shows
    // would-skip vs would-write). Match the mode's default.
    await runScaffolder(mode, cwd, globalOpts, opts, true, undefined, mode === "new");
  });

  addCommonFlags(
    program
      .command("migrate <id>")
      .description(
        "Run a single migration (e.g. 07-shared-types/m1-shared-types) or a whole phase (e.g. 07-shared-types)",
      )
      .option("--target <dir>", "Path to target repo", process.cwd())
      .option("--mode <mode>", "'new' or 'existing' (default: existing)", "existing")
      .option("--execute", "Actually apply (default is dry-run)")
      .option("--force", "Overwrite divergent files (default: preserve in existing mode)")
      .option("--report-json <path>", "Write a machine-readable migration report"),
  ).action(async (id: string, opts) => {
    const globalOpts = program.opts<{ verbose?: boolean; banner?: boolean }>();
    if (globalOpts.banner !== false) drawBanner();
    const mode = (opts.mode === "new" ? "new" : "existing") as ApplyMode;
    const cwd = resolve(String(opts.target));
    const dryRun = mode === "existing" && !opts.execute;
    const force = opts.force === true || mode === "new";
    await runScaffolder(mode, cwd, globalOpts, opts, dryRun, id, force);
  });

  program
    .command("add-mcp-app <name>")
    .description(
      "Add a second app to apps/<name>/ (name used as given) inside an existing scaffolded repo",
    )
    .option("--target <dir>", "Path to the scaffolded repo", process.cwd())
    .option(
      "--scope <scope>",
      "Npm scope, with leading @. Auto-detected from an existing apps/* package if omitted.",
    )
    .option("--no-tui", "No effect yet: the new app always has its TUI")
    .option("--no-install", "Skip the package-manager install after dependencies change")
    .option("--no-http", "No effect: the new app always has HTTP mode")
    .option("--no-rust-accel", "Skip the rust-accel workspace dep for the new app")
    .action(async (name: string, opts) => {
      const globalOpts = program.opts<{ verbose?: boolean; banner?: boolean }>();
      if (globalOpts.banner !== false) drawBanner();
      const cwd = resolve(String(opts.target ?? process.cwd()));
      // --target defaults to process.cwd(), which agent harnesses reset between
      // commands — name the checkout before anything is written to it.
      process.stdout.write(`add-mcp-app: target ${cwd}\n`);
      assertInsideScaffoldedRepo(cwd);
      // Auto-detect scope from existing apps unless the user passed --scope.
      const scope = typeof opts.scope === "string" ? opts.scope : detectScope(cwd);
      const firstServer = !hasMcpApp(cwd);
      // Funnel both into cmdOpts so applyCmdOptsToConfig populates the IoC config.
      opts.name = name;
      opts.scope = scope;
      // mode='add', dryRun=false, phaseFilter='08-app', force=true (the
      // collision guard in m1-app-port prevents clobbering existing apps).
      // The preflight makes the app's private workspace deps resolvable first,
      // or throws before anything is written.
      let serverNotes: string[] = [];
      await runScaffolder("add", cwd, globalOpts, opts, false, "08-app", true, async (ctx) => {
        const created = await ensureAppWorkspaceDeps(ctx, {
          listWorkspace: pnpmWorkspaceLister(ctx.shell),
        });
        // Here, not after the run: the pins it adds must precede the install.
        if (firstServer) serverNotes = await addFirstServerFiles(ctx.fs, scope);
        return created;
      });
      const fs = makeFs({ cwd, dryRun: false, force: true });
      const log = makeLogger({ verbose: globalOpts.verbose === true });
      const perApp = await writePerAppAgentFiles({ fs, cwd, name, scope, log });
      for (const note of [...serverNotes, ...perApp.notes]) process.stdout.write(`  ${note}\n`);
      const formatNote = await formatNewFiles(makeShell({ cwd, dryRun: false }), cwd, name);
      if (formatNote) process.stdout.write(`  ${formatNote}\n`);
      const ciWarning = staleCiFilterWarning(cwd, name, scope);
      if (ciWarning) log.warn(ciWarning);
    });

  program
    .command("list")
    .description("List discovered phases + migrations")
    .action(async () => {
      const phases = await loadPhases();
      if (phases.length === 0) {
        process.stdout.write("No phases registered yet (framework only).\n");
        return;
      }
      for (const phase of phases) {
        process.stdout.write(`${phase.id}${phase.title ? ` — ${phase.title}` : ""}\n`);
        for (const m of phase.migrations) {
          process.stdout.write(`  • ${m.id} — ${m.title} [${m.appliesTo}]\n`);
        }
      }
    });

  return program;
}

/**
 * Translate commander flag values into config setters. Centralized so adding
 * a new flag only touches one place.
 */
function roleRepoFromOpts(opts: { repo?: string; name?: string }, positional?: string): string {
  if (typeof opts.repo !== "string" || opts.repo.length === 0) {
    throw new Error("role-agent requires --repo <path>, an existing git repository under $HOME.");
  }
  if (positional !== undefined) {
    throw new Error("role-agent writes <repo>/team/<name>/. Pass --repo, not a target directory.");
  }
  if (typeof opts.name !== "string" || opts.name.length === 0) {
    throw new Error("role-agent requires --name <role>.");
  }
  return assertGitRepoRoot(opts.repo);
}

function applyCmdOptsToConfig(cmdOpts: Record<string, unknown>, config: Config): void {
  if (typeof cmdOpts.name === "string") config.global.repoName.set(cmdOpts.name);
  if (typeof cmdOpts.kind === "string") {
    assertScaffoldKind(cmdOpts.kind);
    config.global.kind.set(cmdOpts.kind);
  }
  if (typeof cmdOpts.scope === "string") config.global.scope.set(cmdOpts.scope);
  if (
    typeof cmdOpts.packageManager === "string" &&
    (cmdOpts.packageManager === "pnpm" ||
      cmdOpts.packageManager === "npm" ||
      cmdOpts.packageManager === "bun")
  ) {
    config.global.packageManager.set(cmdOpts.packageManager);
  }
  if (typeof cmdOpts.cliBin === "string") config.cliArtifacts.bin.set(cmdOpts.cliBin);
  if (typeof cmdOpts.cliDir === "string") config.cliArtifacts.dir.set(cmdOpts.cliDir);

  // commander's `.option("--no-X", ...)` yields opts.X === false when the
  // user passed --no-X and opts.X === true (or undefined) otherwise.
  // Set by applyShape, so only init and plan --mode new carry it.
  if (cmdOpts.mcp === "none" || cmdOpts.mcp === "stdio") config.features.mcp.set(cmdOpts.mcp);
  if (cmdOpts.lang === "ts" || cmdOpts.lang === "rust" || cmdOpts.lang === "both") {
    config.features.lang.set(cmdOpts.lang);
  }
  if (cmdOpts.rustAccel === false) config.features.rustAccel.set(false);
  if (cmdOpts.semanticRelease === false) config.features.semanticRelease.set(false);
}

async function runScaffolder(
  mode: ApplyMode,
  cwd: string,
  globalOpts: { verbose?: boolean },
  cmdOpts: Record<string, unknown>,
  dryRun: boolean,
  migrationFilter?: string,
  force = true,
  preflight?: (ctx: MigrationContext) => Promise<PhaseRunResult>,
): Promise<void> {
  // init and plan --mode new settled the shape, and said this already.
  if (cmdOpts.mcp === undefined) {
    for (const note of keptSurfaces(cmdOpts)) process.stderr.write(`${note}\n`);
  }
  const log = makeLogger({ verbose: globalOpts.verbose === true });
  const shell = makeShell({ cwd, dryRun });
  const fs = makeFs({ cwd, dryRun, force });
  const git = makeGit(shell);
  const config = new Config();

  config.global.mode.set(mode);
  applyCmdOptsToConfig(cmdOpts, config);

  const explicitPackageManager =
    cmdOpts.packageManager === "pnpm" ||
    cmdOpts.packageManager === "npm" ||
    cmdOpts.packageManager === "bun"
      ? cmdOpts.packageManager
      : undefined;
  const target = await inspectTarget({
    cwd,
    mode,
    explicitName: typeof cmdOpts.name === "string" ? cmdOpts.name : undefined,
    explicitPackageManager,
  });
  config.global.repoName.set(target.repoName);
  config.global.packageManager.set(target.packageManager);
  if (target.fallbackWarning) log.warn(target.fallbackWarning);
  // Always shown, not verbose-only: a surprising name is re-stamped into every path.
  if (target.repoNameNote) process.stdout.write(`${target.repoNameNote}\n`);
  if (mode !== "existing" && target.packageManager !== "pnpm" && !isRoleAgent(config)) {
    throw new Error(
      `Fresh scaffolds support pnpm only; received --package-manager ${target.packageManager}. ` +
        "Use pnpm for init/new mode, or use apply/migrate --mode existing for package-manager-aware documentation.",
    );
  }
  if (mode === "existing" && migrationFilter === undefined && target.packageManager !== "pnpm") {
    log.warn(
      `Existing ${target.packageManager} repo detected. Minimal agent documentation will use ${target.packageManager}, ` +
        "but the full infrastructure retrofit remains pnpm/Turborepo-oriented; review the dry-run carefully.",
    );
  }
  if (isRepoAgent(config)) tildeMemoryDir(cwd);
  // Phase 01's package.json write used to create the directory. A repo-agent
  // skips that write, and git init needs the directory to exist.
  if (!dryRun) await mkdir(cwd, { recursive: true });
  const existingStrategy = parseExistingStrategy(cmdOpts.existingStrategy);

  const ctx: MigrationContext = {
    config,
    cwd,
    target,
    mode,
    existingStrategy,
    explicitMigration: migrationFilter !== undefined,
    shell,
    fs,
    git,
    log,
    dryRun,
    force,
  };

  let phases = await loadPhases();
  if (phases.length === 0) {
    log.warn("No phases registered.");
    return;
  }

  if (migrationFilter) {
    phases = filterPhases(phases, migrationFilter, log);
    if (phases.length === 0) return;
  }

  const preflightResults = preflight ? [await preflight(ctx)] : [];
  const phaseResults = [...preflightResults, ...(await runPhases(phases, ctx))];

  // RETROFIT.md is meaningful only for `apply --execute` against an existing
  // repo. `init` writes fresh files (nothing was skipped because of mode);
  // `plan` is dry-run so we don't touch disk; `migrate` against `new` mode
  // wouldn't make sense either.
  let intentCount = 0;
  // A repo-agent is not a tool waiting to be retrofitted. The generic
  // intents would tell it to grow a package.json.
  if (mode === "existing" && !dryRun && !isRepoAgent(config) && !isRoleAgent(config)) {
    const intents = collectIntents(phaseResults, ctx);
    intentCount = intents.length;
    if (intents.length > 0) {
      await ctx.fs.writeIfChanged("RETROFIT.md", renderRetrofitMarkdown(intents));
    }
  }

  if (typeof cmdOpts.reportJson === "string") {
    await writeRunReport(cmdOpts.reportJson, {
      commandMode: mode,
      cwd,
      dryRun,
      force,
      existingStrategy,
      explicitMigration: migrationFilter !== undefined,
      ...(migrationFilter === undefined ? {} : { migrationFilter }),
      retrofitIntentCount: intentCount,
      ctx,
      phases: phaseResults,
    });
  }

  // Generated repos depend on the published packages rather than vendoring
  // them, so a run that writes a manifest and stops leaves a repo that cannot
  // build. Runs last: it needs the final state of every manifest on disk.
  const install = await installDependencies({
    phases: phaseResults,
    packageManager: ctx.config.global.packageManager.peek() ?? "pnpm",
    shell: ctx.shell,
    log: ctx.log,
    cwd,
    dryRun,
    enabled: cmdOpts.install !== false,
  });
  if (install.status === "failed") {
    ctx.log.warn(
      `${install.packageManager} install failed: ${install.message}\n` +
        `  The files were written but the workspace is not installed. Fix the error above, ` +
        `then re-run \`${install.packageManager} install\` in ${cwd}.`,
    );
  }

  drawRecap(phaseResults, { retrofitIntentCount: intentCount });
}

function parseExistingStrategy(value: unknown): ExistingStrategy {
  if (value === undefined || value === "safe") return "safe";
  if (value === "full") return "full";
  throw new Error(`Invalid --existing-strategy "${String(value)}"; expected safe or full`);
}

/**
 * Narrow the phase list to a single migration (or a single phase). The filter
 * accepts either:
 *   - "07-shared-types/m1-shared-types" — exact migration id
 *   - "07-shared-types"                — whole phase
 */
function filterPhases(
  phases: ReturnType<typeof loadPhases> extends Promise<infer T> ? T : never,
  filter: string,
  log: { error: (m: string) => void },
): typeof phases {
  const slashIdx = filter.indexOf("/");
  if (slashIdx >= 0) {
    const phaseId = filter.slice(0, slashIdx);
    const phase = phases.find((p) => p.id === phaseId);
    if (!phase) {
      log.error(`No phase named "${phaseId}". Run \`mcp-scaffold list\` to see phases.`);
      return [];
    }
    const migration = phase.migrations.find((m) => m.id === filter);
    if (!migration) {
      log.error(`No migration named "${filter}" in phase "${phaseId}".`);
      return [];
    }
    return [{ ...phase, migrations: [migration] }];
  }
  const phase = phases.find((p) => p.id === filter);
  if (!phase) {
    log.error(`No phase named "${filter}". Run \`mcp-scaffold list\` to see phases.`);
    return [];
  }
  return [phase];
}
