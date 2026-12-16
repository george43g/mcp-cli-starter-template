# @george43g/mcp-scaffold

**Programmable scaffolder + migrator for MCP+CLI+TUI starter projects.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >=24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](https://nodejs.org)

Generates fresh Node.js MCP servers — full Turborepo monorepo with single-bin CLI/TUI/REPL surfaces, optional Rust acceleration, robustness harness (watchdog + logger + shutdown registry), Mintlify-ready docs, and CI matrix — OR retrofits subsets of the rules to your existing MCP server.

```bash
# Fresh scaffold
npx @george43g/mcp-scaffold init my-tool --name foo

# Retrofit an existing repo (dry-run by default; --execute to write)
npx @george43g/mcp-scaffold apply --target ~/repos/my-existing-mcp

# Deliberately preview starter infrastructure against a generic repo
npx @george43g/mcp-scaffold plan --target ~/repos/my-existing-mcp --existing-strategy full

# Emit a machine-readable companion to the recap
npx @george43g/mcp-scaffold apply --target ~/repos/my-existing-mcp --report-json /tmp/report.json

# List all 21 migrations across 10 phases
npx @george43g/mcp-scaffold list
```

## Running from a source checkout

`mcp-scaffold` on PATH is usually a pnpm global link to this directory, which
runs `dist/cli.js` — and nothing rebuilds `dist/` on `git pull`. So when
`src/` or `bin/` holds a file newer than `dist/cli.js`, the CLI refuses to run:

```
mcp-scaffold: STALE BUILD: src/core/program.ts is newer than dist/cli.js (…) — refusing to run.
  rebuild:   pnpm --filter @george43g/mcp-scaffold build
  override:  MCP_SCAFFOLD_ALLOW_STALE=1 mcp-scaffold …
```

It only fires from a checkout: the published package ships no `src/`.
`src/generated/` is ignored, since every test run rewrites it.

## Generated docs follow the generated tree

The agent guide, `docs/PROJECT_STATE.md` and the README describe what the run
actually produced: no `apps/rust-accel/` under `--no-rust-accel`, and the
runtime kits listed as npm dependencies rather than `packages/` source. The
README's CI badge points at the target's own GitHub `origin` (a comment when it
has none, or when the target sits inside another checkout), npm installs are
marked "once published", and the hero GIFs stay commented out until the
screenshots workflow renders them. The templates carry `<!-- if:flag -->` …
`<!-- endif:flag -->` blocks for this (`if:!flag` inverts); only templates
exempt from the golden byte-equality check may use them.

Generated repos pin `@biomejs/biome` exactly and stamp `biome.json`'s `$schema`
from the same constant (`src/core/biome-version.ts`); a caret range let a fresh
install pull a newer CLI than the schema, and every lint warned twice.
`tests/biome-version.test.ts` keeps the constant, this repo's own pin and both
of its `biome.json` files in step.

## Commands

```
mcp-scaffold init [target]              fresh scaffold (defaults to cwd)
mcp-scaffold init --kind repo-agent     a fleet agent home: no Node package, no tool
mcp-scaffold init --kind role-agent --name <role> --repo <path>
                                        team/<role>/ inside an existing git repo
mcp-scaffold apply [--target <dir>]     retrofit an existing repo (dry-run; --execute to apply)
mcp-scaffold plan  [--target <dir>]     dry-run preview only
mcp-scaffold migrate <id>               run a single migration or one whole phase
mcp-scaffold add-mcp-app <name>         add apps/<name>/ to an existing scaffolded repo
mcp-scaffold list                       list discovered phases + migrations
```

Feature opt-outs (init/apply/plan/migrate):

```
--no-tui                 skip Ink/React TUI
--no-http                skip Streamable HTTP transport
--no-rust-accel          skip napi-rs crate
--no-semantic-release    skip semantic-release workflow
--no-install             skip the package-manager install
```

Runtime distribution:

- Generated repos depend on the published `@george43g/robustness`, `cli-kit`,
  `tui-kit` and `secret-store` rather than vendoring their source.
- Version ranges are derived from the real package manifests at build time, so
  they cannot drift behind what is actually published.
- `tsconfig`, `vitest-config` and `biome-config` are still generated: they are
  per-monorepo config, deliberately never published.

## Installing dependencies

Because the runtime comes from the registry, a run that writes a manifest and
stops would leave a repo that cannot build. So the last thing a run does is
install — with the package manager it detected, once, in the target directory.

It only runs when the run actually changed a dependency declaration
(`package.json` or `pnpm-workspace.yaml`), and never during a dry run. Pass
`--no-install` to skip it — useful for offline work, or when generating a
reference tree you do not intend to build (this repo's own `regen:example` does
exactly that).

A failed install is a warning, not a failure: the files are on disk, and the
warning tells you which command to re-run and where once the cause is fixed.

## Naming

The name you pass is the app's name, used as given — nothing is appended and
nothing is stripped. `--name foo` gives `apps/foo/`, package `<scope>/foo`,
bin `foo`, dev server `foo-dev`; `--name foo-mcp` gives `apps/foo-mcp/`,
package `<scope>/foo-mcp`, bin `foo-mcp`, dev server `foo-mcp-dev`. The
command name `--help` prints is read from the app's `bin`, not derived from its
package name. Names that would collide with a workspace or package every
generated repo already has (`rust-accel`, `shared-types`, `tsconfig`,
`vitest-config`, `biome-config`, `build-config`, and the published kits) are
rejected.

A fresh scaffold names its private root package `<name>-workspace`, so
`pnpm --filter <name>` reaches the app: pnpm matches an exact unscoped name
before a scoped one, and a root also called `<name>` would win. An existing
repo's root name is never changed.

On an existing repo (`apply`, `migrate`), the name comes from `--name`; failing
that, from the one `apps/*` workspace that depends on `@george43g/mcp-kit` (so
a repo generated with root `foo` and app `apps/foo-mcp` keeps re-stamping
`apps/foo-mcp`); failing that, from the root `package.json`. When several apps
depend on mcp-kit, the root name is used and the command prints which name it
chose and why.

A monorepo with no MCP app at all is fine: the generated CI's MCP gates
(`for-each-mcp-app.mjs`, `check-stdout-purity.mjs`) skip with a notice when no
`apps/*` workspace depends on `@george43g/mcp-kit`.

## Adding a second app

`add-mcp-app <name>` prints the resolved `--target` first (it defaults to the
current directory), then checks the private workspace packages the new app
depends on — `build-config`, `tsconfig`, `vitest-config`, `shared-types` —
before writing anything. A missing one is created, only when its directory is
absent too; an existing one is never modified. If one is present but lacks an
export the app imports, or cannot be created, the command fails naming the
package, the export and the fix, and writes nothing.

It recognises a scaffolded repo by an `apps/*` workspace that depends on
`@george43g/mcp-kit` or has a scoped package name — not by a `-mcp` directory
name — and takes the npm scope from it. If the repo's
`.github/workflows/ci.yml` predates the marker-derived gates and still selects
`--filter "<scope>/*-mcp"`, adding an app without that suffix prints a warning
naming the file and the `--filter <scope>/<name>` to add beside it.

Existing-target policy:

- Generic repositories default to `--existing-strategy safe`.
- Complete starter-derived layouts continue receiving compatible full
  migrations.
- `--existing-strategy full` and a named `migrate <id>` are explicit opt-ins.
- `--existing-strategy full` on a tree with **no root `package.json`** (a
  docs-only repo, say) also runs the layers that are otherwise `init`-only —
  root workspace files, `apps/<name>/`, and `apps/rust-accel/` unless
  `--no-rust-accel` — **create-only**: a file already there is kept even under
  `--force`, and the recap lists what was kept. Without this, `full` laid down
  configs, CI and agent docs around an app that did not exist. With a root
  `package.json`, project code already lives there, so those layers still skip
  and leave their RETROFIT.md breadcrumb: porting a second app beside an
  existing one is a merge, not a copy.

## What gets generated

9 phases applied in order, 21 migrations, 120 generated template entries. Phases 04-robustness, 05-utility-pkgs and 06-mcp-kit are gone, not renumbered — those packages are published, so generated repos take a registry dependency instead of a vendored copy:

| Phase | Scope |
|-------|-------|
| 01-bootstrap | mode, package manager, name, monorepo skeleton |
| 02-toolchain | mise, node, git, .gitignore (LFS anti-footgun), .gitattributes |
| 03-configs | shared tsconfig + biome + vitest + full turbo.json |
| 07-shared-types | Zod schemas + Rust drift-check |
| 08-app | the user-facing tool — single bin, MCP/CLI/TUI/REPL, dev MCP proxy, stress harness |
| 09-rust-accel | optional napi-rs v3 crate with hand-mirrored types |
| 10-docs-readme | Mintlify scaffold + reference markdown + public-style README |
| 11-agent-files | full starter agent config, or minimal package-manager-aware docs for non-starter repos |
| 12-ci-release | matrix CI + disabled semantic-release + screenshots CI + .releaserc + .npmignore |

### The generated `turbo.json` contract

Every task that RUNS tests declares **`build` as well as `^build`**.

`^build` builds a package's *dependencies*, not the package itself. A generated
repo's test suite spawns its own bin (`dist/cli.js`) to assert the log directory
is branded, so without its own `build` that test passes on any machine where a
previous build left `dist/` lying around, and fails in a fresh clone — the exact
shape a scaffolded repo is in on day one.

This repo learned it the expensive way: the miss was fixed in `test`, its
siblings `test:coverage` and `test:no-native` were not checked, and the next
release job died in a fresh checkout after every PR check had gone green.
`pnpm check:turbo-tasks` now asserts the property across all three surfaces —
canonical, this generator, and the tracked `example/` — with a positive control
so a broken matcher cannot read as "clean".

**If you add a test-running task to the generated turbo config, give it
`build`.**

### The generated TypeScript projects

The root `tsconfig.json` is a `tsc -b` solution, and `pnpm typecheck` is
`tsc -b` over it. `07-shared-types` registers `packages/shared-types` and its
`tsconfig.test.json` (which is what type-checks its tests — the package's own
tsconfig excludes them); `08-app` registers `apps/<name>`, whose tsconfig
references `packages/shared-types`. `add` appends the new app the same way.
The kits come from npm, so the template's references to their workspace
directories are dropped at write time.

Generated repos also get `scripts/check-test-projects.mjs`. Their `pnpm verify`
and Ubuntu CI run it before `tsc -b`, so a new test file cannot silently fall
outside the root solution. The agent-file phase includes the `mise mcp` server
in both `.mcp.json` and OpenCode's `opencode.json`.

## Diff-safe retrofit

`apply` defaults to **dry-run** and a safe target profile. Generic repositories
receive minimal agent documentation rather than the full starter
infrastructure. When you pass `--execute`, files that already exist AND diverge
from the template are **preserved** by default. Pass `--force` to overwrite
them.

```
$ mcp-scaffold apply --target ~/repos/my-mcp --execute
  18 applied · 7 skipped · 6 divergent files preserved (pass --force to overwrite) · 0 failed

  Divergent files (preserved)
    10-docs-readme/m1-docs-readme
      · README.md
      · docs/GUARDRAILS_MCP_RESPONSES.md
    12-ci-release/m1-ci-release
      · .github/workflows/ci.yml
      · ...

  → 3 retrofit intents captured. Open RETROFIT.md for manual steps + ready-to-paste AI prompts.
```

## RETROFIT.md — the per-repo retrofit checklist

For migrations that **couldn't auto-apply** to your repo (the 'new'-only ones that lay down a fresh monorepo skeleton, port the whole `apps/<name>/` tree, or add the optional Rust acceleration crate), `apply --execute` writes a `RETROFIT.md` at the target repo root. Each section contains:

- What the migration would have done in a fresh scaffold
- Why it couldn't be auto-applied (mode mismatch, divergent files, etc.)
- Numbered manual steps to apply it by hand
- **A self-contained AI prompt** — copy-paste it into Claude/Cursor/etc. unmodified to have an agent do the retrofit for you

This is the bridge between "the scaffolder applied what it safely could" and "here's what you still need to do." Read it after every apply.

Existing targets are inspected before migrations run: the tool name is derived from `package.json` when `--name` is omitted, and the package manager is detected from an explicit flag, package metadata, then lockfiles. With none of those, a `package.json` means npm; no `package.json` means pnpm, because there is no repo to detect and every manifest the run writes is pnpm's. Non-starter phase 11 runs emit only a minimal `AGENTS.md`, safe symlinks, a Cursor rule, and project skill skeletons using the detected package manager and actual scripts. The recap lists those skeletons under **Action required**.

Fresh scaffolds remain intentionally **pnpm-only**. Passing npm or Bun to `init` or `migrate --mode new` fails before filesystem writes; npm/Bun detection in existing mode is for accurate target documentation, while full infrastructure migrations remain pnpm/Turborepo-oriented.

Fresh output also ships the initial `usage(1)` help docs, completions, and
manpage rather than waiting for a first manual regeneration. The
`cli-artifacts` and `workspace-scaffolding` skills, installable from this repo
with `npx skills add`, keep that workflow portable and explain where official leaf-package generators fit. The root scaffold stays
deterministic; `create-turbo` is a whole-repository bootstrapper, not an
in-place conversion primitive.

## Learn more

- **Source**: [github.com/george43g/mcp-cli-starter-template](https://github.com/george43g/mcp-cli-starter-template)
- **Architect skill** (comprehensive AI guide for every rule + retrofit strategy): see `skills/mcp-starter-architect/SKILL.md` in the source repo
- **Per-subcommand docs**: [docs/scaffolder-cli/](https://github.com/george43g/mcp-cli-starter-template/tree/main/docs/scaffolder-cli)
- **Native scaffolder policy**: [docs/NATIVE_SCAFFOLDERS.md](https://github.com/george43g/mcp-cli-starter-template/blob/main/docs/NATIVE_SCAFFOLDERS.md)

## License

MIT
