# example-cli

A command-line tool with one bin, `example-cli`, and the agent skill that
teaches it.

```bash
example-cli list . --limit 10        # compact text, piped or not
example-cli list . --json            # the same data as JSON
example-cli noop --input hi --upper  # demo command
example-cli doctor                   # can this machine run it?
```

Text is the default even when stdout is not a terminal, because the usual reader
is an agent and JSON costs it several times as many tokens. `--human` asks for
text by name; `--json` wins if both are given.

## Layout

| Path | What it is |
|---|---|
| `src/commands/<name>.ts` | One command: a Zod input, `run(input, { signal })` that returns data, and a text form |
| `src/command.ts` | The shape every command has |
| `src/cli.ts` | Wires the commands to commander, picks text or JSON, sets the exit code |
| `src/log-brand.ts` | Names the log folder and the `EXAMPLE_CLI_*` variables |
| `.usage.kdl` | Generated from `src/cli.ts`; the completions, manpage and `docs/cli/` come from it |

## Add a command

1. Copy `src/commands/noop.ts` and change the input, `run` and `text`.
2. Wire it in `src/cli.ts`.
3. Add a row and an example to the skill, `skills/example-cli/SKILL.md`.
4. Run `pnpm artifacts`, then `pnpm test`. The tests fail if the spec or the
   skill does not match the real commands.

Keep commander, stdout and exit codes out of the command file. A server added
later wraps the same `run`, so nothing has to be rewritten.

## Environment

See [.env.example](.env.example).
