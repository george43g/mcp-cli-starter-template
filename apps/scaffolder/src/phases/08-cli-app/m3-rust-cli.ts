/**
 * 08-cli-app/m3-rust-cli: the tool in Rust, for `--lang rust` and `both`.
 *
 * `lib/app-rs/` mirrors apps/example-cli-rs/ byte for byte. Alone, the crate is
 * the tool, `apps/<name>/`. Beside a TypeScript CLI it is `apps/<name>-rs/`.
 */

import { Migration, type MigrationContext, type MigrationResult } from "../../core/migration.js";
import { portPackage } from "../../core/package-port.js";
import { CLI_RUST_APP_PREFIX, languageOf } from "../../core/shape.js";
import { requireRepoName } from "../../core/target-inspection.js";
import { withoutRustSuffix } from "../../core/templating.js";

const cargoWorkspace = (app: string) => `[workspace]
resolver = "2"
members = ["apps/${app}"]

[profile.release]
lto = "thin"
strip = true
`;

/**
 * Cargo keeps Cargo.lock sorted by package name, and the tool's name decides
 * where its own entry goes. Out of order, `cargo --locked` refuses the file.
 */
export function sortLockPackages(lock: string): string {
  const [header = "", ...packages] = lock.trimEnd().split("\n\n[[package]]\n");
  const key = (block: string) => block.match(/^name = "(.+)"\nversion = "(.+)"/)?.slice(1) ?? [];
  const before = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  // Array.sort is stable, so versions of one crate keep cargo's order.
  packages.sort((a, b) => before(key(a)[0] ?? "", key(b)[0] ?? ""));
  return `${[header, ...packages].join("\n\n[[package]]\n")}\n`;
}

export default class RustCliMigration extends Migration {
  readonly id = "08-cli-app/m3-rust-cli";
  readonly title = "Port apps/example-cli-rs/ (the CLI in Rust) and the Cargo workspace";
  readonly appliesTo = "new" as const;

  override async shouldRun(ctx: MigrationContext): Promise<boolean> {
    return languageOf(ctx) !== "ts";
  }

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const alone = languageOf(ctx) === "rust";
    const name = requireRepoName(ctx.config);
    const app = alone ? name : `${name}-rs`;
    const prepare = alone ? withoutRustSuffix : undefined;
    const parts = [
      await portPackage(ctx, {
        pkgDir: `apps/${app}`,
        libPrefix: CLI_RUST_APP_PREFIX,
        skip: (path) => path.startsWith(`apps/${app}/skills/`),
        ...(prepare ? { prepare } : {}),
      }),
      await portPackage(ctx, {
        pkgDir: "skills",
        libPrefix: `${CLI_RUST_APP_PREFIX}skills/`,
        ...(prepare ? { prepare } : {}),
      }),
      await portPackage(ctx, {
        pkgDir: ".",
        libPrefix: "08-cli-app/lib/cargo/",
        extraFiles: [["Cargo.toml", cargoWorkspace(app)]],
        transform: (_path, content) => sortLockPackages(content),
        ...(prepare ? { prepare } : {}),
      }),
    ];
    return {
      ...(parts[0] as MigrationResult),
      filesChanged: parts.flatMap((part) => part.filesChanged ?? []),
      notes: parts.flatMap((part) => part.notes ?? []),
    };
  }
}
