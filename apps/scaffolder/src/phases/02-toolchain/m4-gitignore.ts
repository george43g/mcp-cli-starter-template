/**
 * 02-toolchain/m4-gitignore — write the canonical .gitignore.
 *
 * Comprehensive: deps, build output, native artifacts, env files,
 * MCP host overrides, test coverage, stress reports, logs, editor/OS
 * cruft, turbo, semantic-release, and on-demand-regenerated screenshots.
 */

import {
  appliedStatus,
  Migration,
  type MigrationContext,
  type MigrationResult,
} from "../../core/migration.js";
import { isCliOnly, languageOf, replacePhrases } from "../../core/shape.js";

const GITIGNORE = `# Dependencies
node_modules/
.pnpm-store/

# Build output
dist/
build/
*.tsbuildinfo

# Native artifacts (built per-platform, not checked in)
*.node
apps/rust-accel/target/

# Env files (lock to repo: .env.example only)
.env
.env.local
.env.*.local
.env.development
.env.production
.env.test

# MCP host overrides (each developer's own)
.mcp.local.json

# Test/coverage output
coverage/
.nyc_output/
*.lcov

# Stress harness reports
stress-mcp-report.json
stress-tui-report.json
watchdog-state.json

# Logs
*.log
npm-debug.log*
pnpm-debug.log*
yarn-debug.log*
yarn-error.log*

# Editor/IDE
.vscode/
!.vscode/extensions.json
!.vscode/settings.recommended.json
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# Turbo
.turbo/

# semantic-release
release/
*.tgz

# Screenshots regenerated on-demand
docs/screenshots/*.png
!docs/screenshots/.gitkeep

# Claude Code per-session locks (transient)
.claude/scheduled_tasks.lock

# MCPB artifacts (regenerate with \`pnpm pack:mcpb\`)
*.mcpb

# example/ output is committed (it's the scaffolder-output reference) but
# its install/build artifacts are not. Regenerate with \`pnpm regen:example\`.
example/**/node_modules
example/**/dist
example/**/.turbo
example/**/coverage
example/**/*.tsbuildinfo
example/**/*.node
`;

/** What a server's build and stress runs leave behind; add-mcp-app appends it. */
export const SERVER_IGNORES = [
  "# MCP host overrides (each developer's own)\n.mcp.local.json\n\n",
  "# Stress harness reports\nstress-mcp-report.json\nstress-tui-report.json\nwatchdog-state.json\n\n",
  "# Screenshots regenerated on-demand\ndocs/screenshots/*.png\n!docs/screenshots/.gitkeep\n\n",
  "# MCPB artifacts (regenerate with `pnpm pack:mcpb`)\n*.mcpb\n\n",
] as const;

/** About this template's own repo, not the generated one. */
const TEMPLATE_REPO_IGNORES =
  "\n# example/ output is committed (it's the scaffolder-output reference) but\n" +
  "# its install/build artifacts are not. Regenerate with `pnpm regen:example`.\n" +
  "example/**/node_modules\nexample/**/dist\nexample/**/.turbo\nexample/**/coverage\n" +
  "example/**/*.tsbuildinfo\nexample/**/*.node\n";

const NATIVE_IGNORES =
  "# Native artifacts (built per-platform, not checked in)\n*.node\napps/rust-accel/target/\n";

export default class GitignoreMigration extends Migration {
  readonly id = "02-toolchain/m4-gitignore";
  readonly title = "Write .gitignore";
  readonly appliesTo = "both" as const;

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const rust = languageOf(ctx) !== "ts";
    const content = isCliOnly(ctx)
      ? replacePhrases(".gitignore", GITIGNORE, [
          ...[...SERVER_IGNORES, TEMPLATE_REPO_IGNORES].map((block) => [block, ""] as const),
          [NATIVE_IGNORES, rust ? `# Cargo output\n/target/\n\n${NATIVE_IGNORES}` : NATIVE_IGNORES],
        ])
      : GITIGNORE;
    const outcome = await ctx.fs.writeIfChanged(".gitignore", content);
    return outcome === "unchanged"
      ? { status: "noop" }
      : { status: appliedStatus(ctx.dryRun), filesChanged: [".gitignore"] };
  }
}
