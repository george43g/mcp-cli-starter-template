/**
 * 08-cli-app/m1-cli-app: the tool a plain `init` makes, in TypeScript.
 *
 * `lib/app/` mirrors apps/example-cli/ byte for byte. Its skill moves to the
 * repo root, where every repo skill lives. Phase 11 links it.
 */

import { Migration, type MigrationContext, type MigrationResult } from "../../core/migration.js";
import { portPackage } from "../../core/package-port.js";
import { CLI_APP_PREFIX, isCliOnly, languageOf } from "../../core/shape.js";
import { requireRepoName } from "../../core/target-inspection.js";

export default class CliAppMigration extends Migration {
  readonly id = "08-cli-app/m1-cli-app";
  readonly title = "Port apps/example-cli/ (one bin, one file per command)";
  readonly appliesTo = "new" as const;

  override async shouldRun(ctx: MigrationContext): Promise<boolean> {
    return isCliOnly(ctx) && languageOf(ctx) !== "rust";
  }

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const pkgDir = `apps/${requireRepoName(ctx.config)}`;
    const app = await portPackage(ctx, {
      pkgDir,
      libPrefix: CLI_APP_PREFIX,
      skip: (path) => path.startsWith(`${pkgDir}/skills/`),
      rootReferences: [`./${pkgDir}`],
    });
    const skill = await portPackage(ctx, {
      pkgDir: "skills",
      libPrefix: `${CLI_APP_PREFIX}skills/`,
    });
    return {
      ...app,
      filesChanged: [...(app.filesChanged ?? []), ...(skill.filesChanged ?? [])],
      notes: [...(app.notes ?? []), ...(skill.notes ?? [])],
    };
  }
}
