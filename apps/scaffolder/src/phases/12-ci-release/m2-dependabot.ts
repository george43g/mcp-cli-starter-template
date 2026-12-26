/**
 * 12-ci-release/m2-dependabot — ask GitHub weekly whether the shared kits moved.
 *
 * A generated repo installs the kits from npm by range. Every offline check
 * passes while it sits on an old one, so nothing in `pnpm verify` can say it
 * is behind. This lands `.github/dependabot.yml`, scoped to the kits only:
 * Dependabot opens one grouped pull request when any of them has a newer
 * release, and that pull request runs the repo's own CI.
 *
 * WHY A CONFIG AND NOT THE TEMPLATE'S OWN SCRIPT. The template repo carries
 * `scripts/check-deps-stale.mjs` on a weekly workflow. Stamping that would put
 * one more copy of custom code into every generated repo, where it drifts, and
 * a scheduled job that goes red is read by nobody. A config file has no logic
 * to drift and its result is an open pull request. tooling-scout,
 * 2026-12-08 (knowledge/template-and-dependency-drift.md): "stamp config,
 * never code".
 *
 * WHY THE CONTENT LIVES HERE AND NOT UNDER `lib/`. A `lib/` file goes through
 * `substitute()`, which rewrites `@george43g` to the generated repo's own
 * scope. The kits are published under `@george43g` whatever the repo calls
 * itself, so the glob must not be rewritten. `01-bootstrap/m4-monorepo` writes
 * its `minimumReleaseAgeExclude` glob from code for the same reason.
 *
 * WHY `cooldown.exclude`. Dependabot skips a release younger than 3 days by
 * default. Measured on its first run in a generated repo (recall PR 1,
 * 2026-12-08): mcp-kit 3.2.0 was 2.4 days old and the pull request offered
 * 3.1.0. The kits are excluded from that wait for the reason m4-monorepo
 * excludes them from pnpm's `minimumReleaseAge`.
 *
 * An existing `.github/dependabot.yml` that differs is preserved and reported
 * as divergent, like any other stamped file.
 */

import {
  appliedStatus,
  Migration,
  type MigrationContext,
  type MigrationResult,
} from "../../core/migration.js";
import { PUBLIC_SCOPE } from "../../core/runtime-source.js";
import { languageOf } from "../../core/shape.js";

export const DEPENDABOT_PATH = ".github/dependabot.yml";

export const DEPENDABOT_YML = `# Ask GitHub weekly whether the shared kits this repo installs from npm have a
# newer release, and open ONE pull request when any of them does.
#
# Scoped to \`${PUBLIC_SCOPE}/*\` on purpose. Those are the packages this repo
# shares with every other tool built from the same starter, so a fix published
# there is a fix this repo is waiting for. No offline check can see that it is
# behind: the tree agrees with itself, and every gate passes. Everything else
# in the dependency tree is left alone; widen \`allow\` if you want more.
#
# The pull request runs this repo's CI. Merge it when CI is green. Read the
# kit's CHANGELOG first when the version is a new major, or a new minor of a
# 0.x kit: Dependabot raises the range in package.json for both, and a 0.x
# minor may break.
#
# \`cooldown.exclude\` lifts Dependabot's default wait of 3 days after a
# release, for the kits only. That wait guards against a hijacked third-party
# package; these are packages you already trust, and without the exclusion a
# fix published on a Saturday is skipped on Monday and arrives a week later.
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
      day: "monday"
    allow:
      - dependency-name: "${PUBLIC_SCOPE}/*"
    groups:
      kits:
        patterns:
          - "${PUBLIC_SCOPE}/*"
    cooldown:
      exclude:
        - "${PUBLIC_SCOPE}/*"
`;

export default class DependabotMigration extends Migration {
  readonly id = "12-ci-release/m2-dependabot";
  readonly title = "Write .github/dependabot.yml (weekly kit updates)";
  readonly appliesTo = "both" as const;

  override async shouldRun(ctx: MigrationContext): Promise<boolean> {
    // A Rust CLI uses no kit. add-mcp-app writes this file with the first server.
    return languageOf(ctx) !== "rust";
  }

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const outcome = await ctx.fs.writeIfChanged(DEPENDABOT_PATH, DEPENDABOT_YML);
    if (outcome === "unchanged") return { status: "noop" };
    if (outcome === "divergent-skipped") {
      return {
        status: appliedStatus(ctx.dryRun),
        notes: ["1 divergent (preserved; pass --force to overwrite)"],
        filesDivergent: [DEPENDABOT_PATH],
      };
    }
    return { status: appliedStatus(ctx.dryRun), filesChanged: [DEPENDABOT_PATH] };
  }
}
