# Project state

> Where this repo is and why. Generated with the repo; keep it current so a
> fresh agent can resume without the chat history.

## Snapshot

Freshly generated from `mcp-cli-starter-template` with `mcp-scaffold`. One tool,
`example-cli`, with three demo commands (`list`, `noop`, `doctor`), its skill, tests
and CI. `pnpm install && pnpm verify` passes as it stands.

## What exists, and why

- **A CLI and a skill, no server.** The tool runs on the machine it is used on
  and keeps nothing between calls, so a server would only hold memory. How to add
  one, and when, is in the root [`AGENTS.md`](../AGENTS.md).
- **Compact text by default.** The usual reader is an agent, and JSON costs it
  several times as many tokens ([ARCHITECTURE.md](ARCHITECTURE.md)).
<!-- if:ts -->
- **One file per command**, free of commander and stdout.
- **Shared code comes from npm**: `@george43g/cli-kit` and
  `@george43g/robustness`. `packages/` holds only this repo's own config.
<!-- endif:ts -->
<!-- if:!ts -->
- **One file per command**, free of stdout and exit codes.
- **Written in Rust**: one file to ship and a fast start. pnpm and Turborepo
  are here only to run the checks.
<!-- endif:!ts -->
<!-- if:both -->
- **The same tool twice**, `example-cli` in TypeScript and `example-cli-rs` in Rust, with the
  same commands. They are separate programs with a skill each.
<!-- endif:both -->

## Verification

<!-- if:ts -->
- `pnpm verify`: lint, docs and skill checks, test-project coverage, typecheck,
  tests, build.
<!-- endif:ts -->
<!-- if:!ts -->
- `pnpm verify`: Biome, rustfmt, clippy, docs and skill checks, tests, build.
<!-- endif:!ts -->
<!-- if:both -->
- `verify` also runs rustfmt, clippy and `cargo test` for `example-cli-rs`.
<!-- endif:both -->
- `pnpm check:usage`: completions, manpage and CLI docs match the program.

## Next steps

1. Replace the demo commands with real ones, and rewrite the skill to match.
<!-- if:ts -->
2. Turn on releases when ready ([RELEASE.md](RELEASE.md)); the pipeline is there
   but off.
<!-- endif:ts -->
<!-- if:!ts -->
2. Decide how to ship the binary; there is no release workflow yet.
<!-- endif:!ts -->

## Resume checklist

- Read [`HANDOFF.md`](../HANDOFF.md), then this file.
- `pnpm install && pnpm verify` to confirm a clean baseline.
- Check `git status` and recent commits for work in flight.
- For multi-hour or risky work, open an ExecPlan
  ([plans/README.md](plans/README.md)).
