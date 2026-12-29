<div align="center">

# mcp-cli-starter-template

**A starter for Node.js command-line tools that AI agents use, with an MCP server when you ask for one, and the scaffolder that ships it.**

[![CI](https://github.com/george43g/mcp-cli-starter-template/actions/workflows/ci.yml/badge.svg)](https://github.com/george43g/mcp-cli-starter-template/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >=24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](https://nodejs.org)

</div>

This repo is two things at once:

1. **Three working apps**: [`apps/example-cli/`](apps/example-cli), a CLI and its agent skill; [`apps/example-cli-rs/`](apps/example-cli-rs), the same tool in Rust; and [`apps/example-repo-mcp/`](apps/example-repo-mcp), an MCP server with single-bin CLI/TUI/REPL surfaces and optional Rust acceleration. CI builds and tests all three.

2. **A programmable scaffolder/migrator** (`apps/scaffolder/`, bin `mcp-scaffold`) — stamps any of them into a new monorepo with CI, docs and release wiring, as 24 ordered migrations across 10 phases. It can also retrofit subsets of the rules to existing MCP servers.

What it generates is committed: [`example-cli/`](example-cli) is a plain `init`, and [`example/`](example) is `init --mcp stdio --tui`. The scaffolder exists because copy-and-rename works once; selective retrofit against existing MCP servers (like `EQStack` or `Gmail-MCP-Server`) needs something programmable.

## Quickstart — scaffold a new tool

```bash
# Future (once published)
npx @george43g/mcp-scaffold init my-tool --name foo

# Today (clone-and-run)
git clone https://github.com/george43g/mcp-cli-starter-template.git
cd mcp-cli-starter-template
mise install
pnpm install
pnpm --filter @george43g/mcp-scaffold build
node apps/scaffolder/dist/cli.js init /path/to/new-tool --name foo
```

That makes a CLI and its skill, with no server. Then, in the new tool's directory:

```bash
cd /path/to/new-tool
git add -A                              # check:skills, part of verify, reads the git index
pnpm verify
node apps/foo/dist/cli.js list .        # compact text, piped or not; --json for data
```

### Do you need a server?

A CLI uses no memory between calls, and an agent with a shell can run it. Add a
server only when something can't.

| You want | Run |
|---|---|
| A CLI and its skill | `mcp-scaffold init <dir> --name foo` |
| That CLI in Rust, or in both languages (`foo` and `foo-rs`) | `mcp-scaffold init <dir> --name foo --lang rust`, or `--lang both` |
| The TypeScript CLI plus a stdio MCP server, HTTP mode, a TUI and the Rust crate | `mcp-scaffold init <dir> --name foo --mcp stdio --tui` |
| A server added to a CLI-only repo later | `mcp-scaffold add-mcp-app <name>` |
| A hosted server | Not built yet: `--mcp hosted` is refused until the server can run behind a gateway |

Pick Rust when the tool needs a fast start, must ship as a single file, or makes
system calls. Otherwise stay with TypeScript, which the shared kits are written for.

### Coverage gates

`pnpm test` runs the suites; `pnpm test:coverage` runs the same suites and
enforces each workspace's thresholds. `packages/*` target 80/70/70/70 and
`apps/*` target 50/40/40/40, but a workspace that does not meet its target yet
declares an explicit floor via `withCoverageFloor()` in its `vitest.config.ts`,
pinned to what it actually measures.

That is a ratchet rather than an aspiration: it fails the moment coverage
regresses, and the gap up to the preset is visible debt instead of silent debt.
Floors move up as tests land, never down. `pnpm verify` runs the coverage
variant, so a green local verify means the gates passed.

## What the scaffolder produces

Ten phases applied in order. Each phase has 1–5 migrations. 07-shared-types, 08-app and 09-rust-accel run only with `--mcp stdio`; 08-cli-app only without it. The other phases leave out or reword what is about a server (`apps/scaffolder/src/core/shape.ts`). Phases 04-robustness, 05-utility-pkgs and 06-mcp-kit are gone, not renumbered — those packages are published, so generated repos take a registry dependency instead of a vendored copy. See `mcp-scaffold list` for the full ordered list, or `skills/mcp-starter-architect/SKILL.md` for the canonical AI-readable guide describing every rule + how to apply it manually.

| Phase | Scope |
|-------|-------|
| 01-bootstrap | Mode, package manager, name, monorepo skeleton |
| 02-toolchain | mise, node version, git, .gitignore (with LFS anti-footgun), .gitattributes |
| 03-configs | Shared tsconfig + biome + vitest packages + full turbo.json (30+ env vars) |
| 07-shared-types | Zod schemas + Rust drift-check |
| 08-cli-app | The default tool: one bin, one file per command, compact text output, usage(1) artifacts, a skill, and the CLI-only README, AGENTS.md, docs and `ci.yml`. In TypeScript, Rust (with a Cargo workspace) or both, as `--lang` says |
| 08-app | The tool with a server — single bin, MCP/CLI/TUI/REPL surfaces, dev MCP proxy, 18-assertion stress harness, MCP Resources demo (`example-repo://server/health`, `example-repo://logs/recent/{n}`; `health://` and `logs://recent/<n>` still read), MCPB Desktop bundle |
| 09-rust-accel | Optional napi-rs v3 crate with hand-mirrored types |
| 10-docs-readme | Mintlify config + MDX scaffold + reference markdown + public-style README + the guard scripts generated CI invokes (`check-docs-links`, `check-stdout-purity`, `check-release-tokens`, and `mcp-apps` + `for-each-mcp-app`, which select the gated apps by their `@george43g/mcp-kit` dependency rather than by name, and skip with a notice when a repo has no MCP app) |
| 11-agent-files | Full agent configuration for starter layouts; package-manager-aware minimal AGENTS.md + skill skeletons for other existing repos |
| 12-ci-release | matrix CI + release-token guard (own workflow, so it can re-run on the `edited` event — the PR body becomes the squash commit message) + manual-only semantic-release (`workflow_dispatch:`, see [docs/RELEASE.md](docs/RELEASE.md)) + screenshots CI + .releaserc + .npmignore |

## Scaffolder usage

```
mcp-scaffold init [target]              fresh scaffold (defaults to cwd): a CLI and its skill
                 --lang rust|both       the CLI in Rust, or one in each language
                 --mcp stdio --tui      the TypeScript CLI plus an MCP server and a TUI
mcp-scaffold add-mcp-app <name>         add an MCP app to an existing repo
mcp-scaffold apply [--target <dir>]     retrofit an existing repo (dry-run; --execute to apply)
mcp-scaffold plan  [--target <dir>]     dry-run preview only
mcp-scaffold migrate <id>               run a single migration or one whole phase
mcp-scaffold list                       list discovered phases + migrations
```

Feature opt-outs (init/apply/plan/migrate):

```
--no-tui                 accepted; has no effect yet
--no-http                accepted; has no effect yet
--no-rust-accel          skip napi-rs crate
--no-semantic-release    skip semantic-release workflow
```

Shared lifecycle code can be consumed from npm or generated as editable source.
See [Shared runtime versus generated source](docs/SHARED_RUNTIME.md).

### Adding an MCP app to a scaffolded repo

In a repo with no MCP app yet, `add-mcp-app` also adds what the first server needs: `.mcp.json`, the `stress` and `check:stdout-purity` scripts, the MCP dependency pins and the `.gitignore` entries. It leaves `ci.yml` and `AGENTS.md` to you and says so.

`add-mcp-app <name>` runs the 08-app phase migration against the existing monorepo with the new name injected. The name is used as given — nothing is appended, and a trailing `-mcp` is kept if you type one: `add-mcp-app foo` scaffolds `apps/foo/` with bin `foo`, writes `.cursor/rules/foo.mdc`, and appends a `foo-dev` entry to `.mcp.json`. Other root files that hard-code the first app's name (root `mise.toml`'s pinned `screenshots` task, README sections) are intentionally not touched — fix those by hand if your scripts need to cover both apps. The npm scope is auto-detected from an existing app's scoped package name (MCP apps first); pass `--scope` to override. In a repo generated before CI selected apps by their `@george43g/mcp-kit` dependency, `ci.yml` still selects `--filter "<scope>/*-mcp"`; adding an app whose name lacks that suffix prints a warning naming the file and the extra `--filter` to add, because that filter would otherwise pass without ever running for the new app.

```bash
mcp-scaffold add-mcp-app billing               # apps/billing-mcp/ under the detected scope
mcp-scaffold add-mcp-app billing --no-rust-accel
mcp-scaffold add-mcp-app billing --scope @acme  # override detected scope
```

### Diff-safe apply (retrofit existing repos)

`apply` and `migrate` against an existing repo default to **dry-run** (just preview the changes). Generic repositories also default to `--existing-strategy safe`, which runs only explicitly compatible migrations; complete starter-derived layouts keep full behavior. Once you pass `--execute`, the scaffolder writes new files but **preserves files that already exist and diverge from the template** — your customizations stay put. The recap groups divergent files by migration:

```bash
mcp-scaffold apply --target ~/repos/my-existing-mcp --execute
# → 18 applied · 7 skipped · 6 divergent files preserved · 0 failed
#   Divergent files (preserved)
#     10-docs-readme/m1-docs-readme
#       · README.md
#       · docs/GUARDRAILS_MCP_RESPONSES.md
#     ...
```

Pass `--force` to overwrite divergent files (e.g. when you've decided to migrate to the canonical version).

Use `--existing-strategy full` to deliberately evaluate starter infrastructure
against a generic repository, or select one migration with `migrate <id>`.
`--report-json <path>` writes a machine-readable companion to the recap.

`init` defaults to `--force` (fresh scaffold semantics — empty dir, no risk).

Names and package managers are inspected before migrations run. Existing repos derive the bare tool name from `package.json` and detect pnpm/npm/Bun from `--package-manager`, package metadata, then lockfiles. Phase 11 emits minimal documentation with the detected package manager and real scripts for non-starter layouts. Fresh scaffolds are intentionally **pnpm-only**; `init` or `migrate --mode new` rejects npm/Bun before writing files.

Fresh output includes a committed first baseline of CLI help markdown, bash/zsh/fish completions, and a manpage. The `cli-artifacts` skill, installable from this repo, keeps that pipeline portable if the MCP app is later removed, while `workspace-scaffolding` records when to use an official framework generator for a new leaf package. See [Native scaffolder policy](docs/NATIVE_SCAFFOLDERS.md).

A generated repo can also turn its skill into a plugin for Claude and ChatGPT: `pnpm plugin` writes it, `pnpm plugin --install` installs it in Claude Code and Codex, and `verify` fails when it no longer matches the skill. See [`skills.md`](skills.md#as-a-plugin).

## Repo layout

```
apps/
  example-repo-mcp/           the live "golden output" — referenced + diffed in CI
  rust-accel/             optional napi-rs v3 crate
  scaffolder/             the programmable scaffolder/migrator
    src/
      core/               Migration base + IoC config + phase runner + helpers
      phases/             01-bootstrap … 12-ci-release (21 migrations, 123 generated template entries)
      ui/                 banner, recap, progress
    bin/cli.ts            commander dispatch
    scripts/              build-templates.mjs (codegen: lib/** → src/generated/templates.ts)
    .usage.kdl            CLI spec → completions + manpage + markdown docs
    mise.toml             docs/completions/manpage tasks

packages/
  robustness, mcp-kit, cli-kit, tui-kit, keymap, cli-usage, secret-store,
  shared-types, tsconfig, biome-config, vitest-config

completions/scaffolder/   bash + zsh + fish completions for mcp-scaffold
docs/                     Mintlify config + MDX pages + reference markdown
docs/scaffolder-cli/      generated per-subcommand markdown
man/                      generated mcp-scaffold(1) manpage
skills/
  mcp-starter-architect/  comprehensive AI guide — every rule, every retrofit step, plus the
                          add-a-tool and PR-security checklists in references/
  local-bin-wiring/       launch wrappers for local CLIs and MCP stdio servers
  example-repo/           cloned-tool's project skill scaffold
  cli-artifacts/          portable CLI artifact maintenance workflow
  workspace-scaffolding/  native-generator selection workflow
```

## Development

```
pnpm install
pnpm verify                                 # lint + integrity checks + typecheck + coverage tests + build
pnpm check:stdout-purity                    # no console.* in an MCP app's src — JSON-RPC owns stdout
pnpm --filter @george43g/mcp-scaffold test  # golden-output drift test + unit tests
mise run --cd apps/scaffolder smoke         # full end-to-end: init + install + test
mise run --cd apps/scaffolder docs          # regenerate docs/scaffolder-cli/*.md
mise run --cd apps/scaffolder completions   # regenerate completions/scaffolder/*
mise run --cd apps/scaffolder manpage       # regenerate man/mcp-scaffold.1
pnpm check:usage                            # byte-check scaffolder + canonical app artifacts
```

## License

MIT — see [LICENSE](LICENSE).
