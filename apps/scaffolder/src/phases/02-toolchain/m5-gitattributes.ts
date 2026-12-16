/**
 * 02-toolchain/m5-gitattributes — anti-footgun .gitattributes.
 *
 * Specifically prevents Git LFS from grabbing *.db files (a real footgun
 * when a synthetic fixture accidentally lands and stays); normalizes line
 * endings; marks generated napi bindings as `linguist-generated` so they
 * don't pollute "changed files" review noise.
 */

import {
  appliedStatus,
  Migration,
  type MigrationContext,
  type MigrationResult,
} from "../../core/migration.js";
import { isRepoAgent } from "../../core/scaffold-kind.js";

const GITATTRIBUTES = `# Anti-footgun: never auto-track *.db with Git LFS.
# Synthetic fixtures should be regenerated, not committed; real DBs are user data.
*.db -filter -diff -merge text
*.sqlite -filter -diff -merge text
*.sqlite3 -filter -diff -merge text

# Normalize line endings — committed text is LF, even on Windows.
* text=auto eol=lf
`;

// An agent repo keeps a ledger. The scaffold writes its merge line itself, so
// the output does not depend on whether itemlog is installed (CI has none).
const GITATTRIBUTES_AGENT = `${GITATTRIBUTES}docs/itemlog*.rec merge=itemlog
`;

// Only a tool has the Rust crate these name.
const GITATTRIBUTES_TOOL = `${GITATTRIBUTES}
# Generated napi bindings — keep them out of "changed files" review noise.
apps/rust-accel/index.js linguist-generated=true
apps/rust-accel/index.d.ts linguist-generated=true
`;

export default class GitattributesMigration extends Migration {
  readonly id = "02-toolchain/m5-gitattributes";
  readonly title = "Write .gitattributes (anti-LFS-footgun)";
  readonly appliesTo = "both" as const;

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const content = isRepoAgent(ctx.config) ? GITATTRIBUTES_AGENT : GITATTRIBUTES_TOOL;
    const outcome = await ctx.fs.writeIfChanged(".gitattributes", content);
    return outcome === "unchanged"
      ? { status: "noop" }
      : { status: appliedStatus(ctx.dryRun), filesChanged: [".gitattributes"] };
  }
}
