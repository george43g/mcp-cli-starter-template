# Architecture

<!-- if:ts -->
One app, `apps/example-cli`, and four small config packages. What the tool does
lives in the app; the parts every tool shares come from npm.
<!-- endif:ts -->
<!-- if:!ts -->
One app, `apps/example-cli`: a Rust crate in a Cargo workspace. pnpm and Turborepo
run the repo's checks and call cargo through the app's `package.json`.
<!-- endif:!ts -->
<!-- if:both -->

There is a second app, `apps/example-cli-rs`: the same tool as a Rust crate. The two
share no code, only their commands and output. Its differences are
[below](#the-rust-cli).
<!-- endif:both -->

## From a shell line to output

```
example-cli list . --limit 5
   │
<!-- if:ts -->
   ├─ src/cli.ts            commander reads the words and flags
   ├─ src/commands/list.ts  input: Zod checks them
   │                        run(input, { signal }) returns data
   └─ src/cli.ts            --json: the data as JSON
                            otherwise: the command's own text(data)
<!-- endif:ts -->
<!-- if:!ts -->
   ├─ src/main.rs           clap reads the words and flags
   ├─ src/commands/list.rs  the List struct: clap checks them into it
   │                        run() returns data
   └─ src/main.rs           --json: the data as JSON
                            otherwise: the command's own text(data)
<!-- endif:!ts -->
```

<!-- if:ts -->
A command file knows nothing about commander, stdout or exit codes. That is
what lets a server be added later without rewriting it: the server wraps the
same `input` and `run`.
<!-- endif:ts -->
<!-- if:!ts -->
A command file knows nothing about stdout or exit codes, so a test, or another
program, can call the same `run`.
<!-- endif:!ts -->

## Output

<!-- if:ts -->
Text is the default, whether or not stdout is a terminal. cli-kit's
`resolveOutputMode()` gives JSON when stdout is piped unless it is told
otherwise, and an agent's stdout is always piped, so `src/cli.ts` passes
`human: !json`. `--human` asks for the default by name; `--json` wins over it.
<!-- endif:ts -->
<!-- if:!ts -->
Text is the default, whether or not stdout is a terminal, because an agent's
stdout is always piped. `--human` asks for the default by name; `--json` wins
over it.
<!-- endif:!ts -->

Errors go to stderr with exit code 1. A command whose answer is itself a failure
(`doctor` with a failing check) prints its answer and also exits 1.

## The skill

There is no server to list the commands, so `skills/example-cli/SKILL.md` is how an
<!-- if:ts -->
agent finds them. `tests/skill-commands.test.ts` checks every command and flag it
names against the real program. The build copies the skill into `dist/`, so the
npm package carries it.
<!-- endif:ts -->
<!-- if:!ts -->
agent finds them. A test in `src/generated_docs.rs` checks every command and flag
it names against the real program.
<!-- endif:!ts -->

## Generated files

<!-- if:ts -->
`src/cli.ts` → `.usage.kdl` → `completions/`, `man/` and `docs/cli/`. `pnpm
artifacts`, run in the app, regenerates all of them. A test compares the spec with the program, and `pnpm
check:usage` compares the rest with the spec.
<!-- endif:ts -->
<!-- if:!ts -->
`src/main.rs` → `.usage.kdl` → `completions/`, `man/` and `docs/cli/`. `pnpm
artifacts`, run in the app, regenerates all of them. A test compares the spec with the program, and `pnpm
check:usage` compares the rest with the spec.
<!-- endif:!ts -->

<!-- if:ts -->
## Shared packages

| Package | From | Gives the app |
|---|---|---|
| `@george43g/cli-kit` | npm | program builder, colour, text or JSON |
| `@george43g/robustness` | npm | NDJSON logger with redaction; also retry, timeouts and rate limits when you need them |
| `@george43g/cli-usage` | npm, tests only | `.usage.kdl` from the commander program |
| `tsconfig`, `biome-config`, `vitest-config`, `build-config` | `packages/` | this repo's own config |

Upgrade a kit with `pnpm up @george43g/cli-kit`. Dependabot opens a pull request
when one has a new release.
<!-- endif:ts -->
<!-- if:!ts -->
## Versions

`mise.toml` pins Rust, and CI installs that version. `Cargo.lock` is committed;
CI fails when it does not match `Cargo.toml`. `cargo update` moves the crates.
A new clap or `clap_usage` can change `.usage.kdl`: run `pnpm artifacts` after it.
<!-- endif:!ts -->
<!-- if:both -->

## The Rust CLI

`apps/example-cli-rs` has the same parts under other names: `src/main.rs` for
`src/cli.ts`, a clap struct for the Zod input, `src/log.rs` for robustness (the
same log line, with no redaction), and `src/generated_docs.rs` for the tests of
the skill and `.usage.kdl`.

`mise.toml` pins Rust, and CI installs that version. `Cargo.lock` is committed;
CI fails when it does not match `Cargo.toml`. A new clap or `clap_usage` can
change its `.usage.kdl`: run `pnpm artifacts` there after `cargo update`.
<!-- endif:both -->
