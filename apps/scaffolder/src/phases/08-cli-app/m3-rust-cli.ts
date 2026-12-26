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
 * Rewrite Cargo.lock as cargo would for a tool called `app`; `cargo --locked`
 * refuses any other text. Cargo sorts it by package name, then version. When
 * the tool shares its name with a dependency (`log`), every reference to that
 * dependency carries its version.
 */
export function lockFor(app: string, lock: string): string {
  const [header = "", ...blocks] = lock.trimEnd().split("\n\n[[package]]\n");
  const packages = blocks.map((text) => {
    const [, name = "", version = ""] = text.match(/^name = "(.+)"\nversion = "(.+)"/) ?? [];
    // Only the tool itself has no registry source.
    return { text, name, version, own: !text.includes("\nsource = ") };
  });
  // The tool's version, 0.0.0, is the lowest. Array.sort is stable, so versions
  // of one dependency keep cargo's order.
  packages.sort((a, b) =>
    a.name === b.name ? Number(b.own) - Number(a.own) : a.name < b.name ? -1 : 1,
  );
  const twin = packages.find((entry) => entry.name === app && !entry.own);
  const texts = packages.map(({ text }) =>
    twin ? text.replaceAll(`\n "${app}",`, `\n "${app} ${twin.version}",`) : text,
  );
  return `${[header, ...texts].join("\n\n[[package]]\n")}\n`;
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
        transform: (_path, content) => lockFor(app, content),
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
