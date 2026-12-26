# example-cli-rs

A command-line tool in Rust with one bin, `example-cli-rs`, and the agent skill
that teaches it.

```bash
example-cli-rs list . --limit 10        # compact text, piped or not
example-cli-rs list . --json            # the same data as JSON
example-cli-rs noop --input hi --upper  # demo command
example-cli-rs doctor                   # can this machine run it?
```

Text is the default even when stdout is not a terminal, because the usual reader
is an agent and JSON costs it several times as many tokens. `--human` asks for
text by name; `--json` wins if both are given.

## Install

From the repo root, with the Rust version `mise.toml` pins (`mise install`):

```bash
cargo install --locked --path apps/example-cli-rs
```

## Layout

| Path | What it is |
|---|---|
| `src/commands/<name>.rs` | One command: its input as a clap struct, `run` that returns data, and a text form |
| `src/command.rs` | The trait every command implements |
| `src/main.rs` | Wires the commands to clap, picks text or JSON, sets the exit code |
| `src/log.rs` | The NDJSON log file |
| `src/generated_docs.rs` | Tests that `.usage.kdl` and the skill match the real commands |
| `package.json` | Lets `pnpm build` and `pnpm test` at the repo root run cargo here |
| `.usage.kdl` | Generated from `src/main.rs`; the completions, manpage and `docs/cli/` come from it |

## Add a command

1. Copy `src/commands/noop.rs`, add it to `src/commands/mod.rs`, and change the
   input, `run` and `text`. The doc comments are the help text.
2. Wire it in `src/main.rs`: one line in `Commands`, one in `main`.
3. Add a row and an example to the skill, `skills/example-cli-rs/SKILL.md`.
4. Run `pnpm artifacts`, then `pnpm test`. The tests fail if the spec or the
   skill does not match the real commands.

Keep stdout and exit codes out of the command file.

## Dependencies

| Crate | For |
|---|---|
| `clap` | Arguments and help |
| `serde`, `serde_json` | `--json` and the log lines |
| `jiff` | Dates as text; the standard library has none |
| `clap_usage` | Tests only: writes `.usage.kdl` |

## Environment

| Variable | Purpose |
|---|---|
| `EXAMPLE_CLI_RS_LOG_DIR` | Folder for the log files. Default: one named after the tool in the system temp folder |
| `EXAMPLE_CLI_RS_LOG_LEVEL` | `debug` (default), `info`, `warn`, `error` or `silent` |
| `EXAMPLE_CLI_RS_LOG_KEEP_FILES` | How many old log files to keep (default: 5) |
