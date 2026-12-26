/**
 * 08-cli-app/m2-cli-repo: the root files whose CLI-only text is its own.
 *
 * README, AGENTS.md, the docs and ci.yml. Phases 10 to 12 write the rest and
 * skip these paths (core/shape.ts).
 */

import { Migration, type MigrationContext, type MigrationResult } from "../../core/migration.js";
import { portPackage } from "../../core/package-port.js";
import { CLI_REPO_PREFIX, forLanguage, isCliOnly, languageOf } from "../../core/shape.js";
import { requireRepoName } from "../../core/target-inspection.js";
import { GITHUB_SLUG_TOKEN, targetGithubSlug } from "../10-docs-readme/m1-docs-readme.js";

export default class CliRepoMigration extends Migration {
  readonly id = "08-cli-app/m2-cli-repo";
  readonly title = "Write the CLI-only README, AGENTS.md, docs and ci.yml";
  readonly appliesTo = "both" as const;

  override async shouldRun(ctx: MigrationContext): Promise<boolean> {
    return isCliOnly(ctx);
  }

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const slug = await targetGithubSlug(ctx);
    return portPackage(ctx, {
      pkgDir: ".",
      libPrefix: CLI_REPO_PREFIX,
      flags: { "github-remote": slug !== undefined },
      transform: (path, content) => {
        const text = forLanguage(path, content, languageOf(ctx), requireRepoName(ctx.config));
        return path === "README.md" && slug ? text.replaceAll(GITHUB_SLUG_TOKEN, slug) : text;
      },
    });
  }
}
