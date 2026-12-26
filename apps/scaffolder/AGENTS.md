# Scaffolder subsystem — Agent Guide

> Scoped guide for `apps/scaffolder/` (bin `mcp-scaffold`). The repo-wide map is
> the root [`AGENTS.md`](../../AGENTS.md); read it first for orientation, the
> golden-output rule, and root commands.

The scaffolder is the meta-tool: 10 phases, 24 migrations, 233 generated
template entries. It drives `init` (fresh scaffold: a CLI and its skill, or
with a server under `--mcp stdio --tui`), `apply`
(target-profile-aware retrofit), `migrate <id>` (single migration), and
`add-mcp-app` (append an MCP app to an already-scaffolded monorepo —
runs only the 08-app phase under `mode='add'` with a collision guard).

Before retrofitting a real MCP server, read
[`skills/mcp-starter-architect/SKILL.md`](../../skills/mcp-starter-architect/SKILL.md)
and the safety invariants in
[`docs/scaffolder-cli/retrofit-findings.md`](../../docs/scaffolder-cli/retrofit-findings.md).

## Architecture

**Migration = atomic ruleset application.** Each migration is a class extending
`Migration`, lives at `src/phases/<NN>-<slug>/m<N>-<slug>.ts`. Its `apply()`
reads from the IoC `ctx.config`, writes via `ctx.fs.writeIfChanged`, and
returns a `MigrationResult`.

**Phase = a directory of related migrations.** Each phase has an `index.ts`
exporting `{ order, id, title, migrations }`. Phases run sequentially in
numeric order via the static barrel `src/phases/index.ts` (vite-friendly).

**IoC config** (`src/core/config.ts`): hand-rolled root object with
`configLeaf<T>` leaves. Reading `await ctx.config.global.repoName.get()` fires
an inquirer prompt iff the value hasn't been pre-set via a commander flag.
`.peek()` reads without prompting (for `skipIf` predicates).

**Two shapes** (`src/core/shape.ts`): `isCliOnly(ctx)` answers whether the repo
has no server. The CLI-only app and its own root files come from
`phases/08-cli-app/lib/{app,repo}/`; `portPackage` drops or rewords every other
template through `forCliOnly`. **A new template file that is about MCP, the TUI
or Rust goes in `SERVER_ONLY`**; `tests/shape.test.ts` fails on a leftover.
`--mcp stdio --tui` must keep matching `example/`.

**Three languages** (`languageOf(ctx)`: `ts`, `rust`, `both`), for a CLI-only repo.
`08-cli-app/lib/app-rs/` mirrors `apps/example-cli-rs/`; `lib/cargo/Cargo.lock`
mirrors the root one. `lib/repo/` is written for TypeScript, with `<!-- if:rust -->`
(also `ts`, `both`, `!ts`) blocks for the rest; `forLanguage` rewords `ci.yml` and
`docs.json`. **Keep the tool's name out of `.rs` files** (use `CARGO_PKG_NAME`), or
rustfmt fails at some name lengths. `tests/rust-cli.test.ts` covers all of it.

**Lib → templates codegen**: `scripts/build-templates.mjs` walks
`phases/<NN>-<slug>/lib/**` and emits `src/generated/templates.ts` as
`{ [relPath]: string }` (gitignored). Migrations read via
`TEMPLATES['04-robustness/lib/src/env.ts']`. The single Vite bundle ships
`npx`-friendly.

**Target-profile-aware apply**: target inspection
(`src/core/target-inspection.ts`) classifies fresh, complete starter-derived,
and generic existing repositories. Generic targets default to
`--existing-strategy safe`, so only migrations marked `safe-any-existing` run.
Complete starter layouts retain full behavior. `--existing-strategy full` or a
named `migrate <id>` is the conscious opt-in to broader changes.

**Diff-safe writes**: `fs.writeIfChanged` honors `force`. In existing mode
(force=false), files that exist + diverge are returned as `divergent-skipped`
(preserved). `init` defaults to force=true. `--force` is the conscious
overwrite.

**Run reports**: `--report-json` (`src/core/run-report.ts`) emits a
schema-versioned machine-readable companion to the human recap.

**Published packages** (`src/core/runtime-source.ts`): generated repos depend
on `robustness`, `cli-kit`, `tui-kit` and `secret-store` from npm rather than
vendoring their source, so those phases and their `lib/` mirrors no longer
exist. Ranges are DERIVED at build time from `packages/*/package.json` into
`src/generated/published-versions.ts` — never hand-write one. There is no
`--runtime-source` flag; see [`docs/SHARED_RUNTIME.md`](../../docs/SHARED_RUNTIME.md).

Patterns lifted from oclif (and explicitly skipped) are documented in
[`src/core/CREDITS.md`](src/core/CREDITS.md).

## Commands (run from `apps/scaffolder/`)

| Command | Purpose |
|---|---|
| `pnpm build:templates` | Codegen: scan `lib/**` → `src/generated/templates.ts` |
| `pnpm start -- <args>` | Run via tsx (dev) |
| `pnpm dev` | `vite build --watch` |
| `pnpm test` | All scaffolder tests (unit + integration + golden + migrations) |
| `mise run smoke` | E2E: scaffold every shape into /tmp + assert install + tests pass |
| `mise run docs` | Generate `docs/scaffolder-cli/*.md` |
| `mise run completions` | bash + zsh + fish |
| `mise run manpage` | `man/mcp-scaffold.1` |
| `pnpm artifacts` | Regenerate all scaffolder usage artifacts |
| `pnpm check:usage` | Byte-check scaffolder usage artifacts vs `.usage.kdl` |

From the repo root, `node scripts/evaluate-retrofit.mjs` evaluates a target
repo's committed revision in an isolated clone (see
[`docs/scaffolder-cli/evaluations/`](../../docs/scaffolder-cli/evaluations/)).

## Adding a new migration

1. Identify the right phase. Add a new file
   `src/phases/<NN>-<slug>/m<N>-<slug>.ts`.
2. Extend `Migration` base. Set `id`, `title`,
   `appliesTo: 'new' | 'existing' | 'both'`. Mark it `safe-any-existing` only
   if it cannot damage a generic existing repository.
3. Implement `apply(ctx)`. Use `portPackage` if you're shipping a whole
   subtree; use `ctx.fs.writeIfChanged` directly for one-offs.
4. Register the migration in the phase's `index.ts`.
5. If the migration ships verbatim files, copy them into `lib/` (the golden
   drift test will catch mismatches with the canonical source).
6. Add a test in `tests/migrations.test.ts`.
7. Re-run `mise run smoke` to verify the scaffold + install + test loop still
   passes.

## Adding a new phase

1. `mkdir src/phases/<NN>-<slug>/` (next two-digit prefix).
2. Add at least one migration class + `index.ts` exporting the `Phase`.
3. Add the import + push in `src/phases/index.ts` (the static barrel).
4. If the phase ships templates, add the canonical path mapping to
   `LIB_TO_CANONICAL` in `tests/golden.test.ts`.

## Golden-output drift rules

`tests/golden.test.ts` byte-compares every `lib/**` file against its canonical
sibling per `LIB_TO_CANONICAL`. When you edit a canonical file that has a
`lib/` mirror (or vice versa), sync the other side in the same change, then
re-run `pnpm test`. Intentional divergences require an `EXEMPT_LIB_PATHS`
entry with a justifying comment. The tracked `example/` (`--mcp stdio --tui`) and
`example-cli/` (plain `init`) outputs are a third surface: regenerate them with
`pnpm regen:example` and `pnpm regen:example-cli` from the repo root when
generated output changes. `08-cli-app/lib/repo/` has no canonical file; the
`example-cli/` diff in CI is what covers it.

**`.tmpl` suffix.** A `lib/` file whose real name would make a tool treat
the template as live config is stored as `<name>.tmpl`; `build-templates.mjs`
emits it under `<name>` and the golden test compares it against `<name>`'s
canonical. `08-app/lib/tsconfig.json.tmpl` is the one that needs it: named
`tsconfig.json`, the editor adopted it as the project for all of `08-app/lib/`
and reported errors on template text. `golden.test.ts` fails if a
`tsconfig.json`/`jsconfig.json` reappears under any `lib/`. The sibling
`src/phases/tsconfig.json` (`noCheck`, extends this app's tsconfig, referenced
by no build) catches every other `lib/` file, which would otherwise fall into
an inferred project that still reports unresolved imports.

**No symlinks in `lib/`.** `build-templates.mjs` and the golden test walk
regular files only, so a symlink under `lib/` would never ship. Phase 11
creates links at stamp time instead: `CLAUDE.md` → `AGENTS.md`, and
`.agents/skills/<name>` and `.claude/skills/<name>` → `../../skills/<name>` for
the one stamped skill, the tool's own
(`src/phases/11-agent-files/skill-links.ts`). Never stamp a generic skill:
copies drift (DEFERRED #49). In an existing repo a skill that is a real
directory in either install tree is left in place and reported, and a symlink the OS refuses
(Windows without Developer Mode) becomes a follow-up, not a failure.
`11-agent-files/lib/AGENTS.md.tmpl` is the generated guide, stored under a
name no tool loads (DEFERRED #51).

**Project references in generated output.** Porting a template through
`portPackage` drops tsconfig references to packages the generated repo takes
from npm (`withoutPublishedReferences`, in the same pass that rewrites their
`workspace:*` ranges), and `rootReferences` appends the ported workspace to
the root solution tsconfig so its `tsc -b` covers it. A root tsconfig that is
not solution-shaped (`"files": []`) is left alone with a note.

`regen:example`, CI's sync check and the release workflow's post-bump resync
all call one script — `scripts/regen-example.mjs`. Change the regen sequence
there, never in a workflow step: two hand-synced copies is how it drifted
before (DEFERRED #17). You do **not** need to run it after a release any more;
the release commits the resync itself (#22).

## Troubleshooting

- **Golden test fails**: someone edited canonical or `lib/` without syncing.
  Sync the diverging side, re-run `pnpm --filter @george43g/mcp-scaffold test`.
- **`pnpm verify` fails on `example-repo-mcp` tests**: rust-accel may have
  regenerated `index.{js,d.ts}` — sync to `src/phases/09-rust-accel/lib/`.
- **CI smoke fails locally but not in CI** (or vice versa): pnpm defaults to
  `--frozen-lockfile` in CI; pass `--no-frozen-lockfile` for the scaffolded
  output which has no lockfile yet.
- **Biome reformatted a `lib/` file**: should not happen (biome.json excludes
  `apps/scaffolder/src/phases/**/lib`). If it does, the exclusion glob may
  need fixing.
- **`check:usage` / `cli-artifacts-drift` red on a fresh CI run with no spec
  change**: usage(1) emits slightly different completion shells across minor
  versions. `mise.toml` pins `usage = "3.3.0"` in three places (root,
  `apps/example-repo-mcp/`, scaffolder lib mirror) so local and CI stay
  byte-equal. To bump: change the pin in all three, regenerate via
  `mise run --cd apps/scaffolder docs completions manpage` and
  `pnpm artifacts` in `apps/example-repo-mcp/`, commit the new bytes.
- **The socket-based stress runner fails with `listen EPERM` under
  `/tmp/tsx-*/*.pipe`**: restricted-sandbox limitation; classify as
  environmental only when an unrestricted rerun passes.
