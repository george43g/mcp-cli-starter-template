# Architecture

One app, `apps/example-cli`, and four small config packages. What the tool does
lives in the app; the parts every tool shares come from npm.

## From a shell line to output

```
example-cli list . --limit 5
   │
   ├─ src/cli.ts            commander reads the words and flags
   ├─ src/commands/list.ts  input: Zod checks them
   │                        run(input, { signal }) returns data
   └─ src/cli.ts            --json: the data as JSON
                            otherwise: the command's own text(data)
```

A command file knows nothing about commander, stdout or exit codes. That is
what lets a server be added later without rewriting it: the server wraps the
same `input` and `run`.

## Output

Text is the default, whether or not stdout is a terminal. cli-kit's
`resolveOutputMode()` gives JSON when stdout is piped unless it is told
otherwise, and an agent's stdout is always piped, so `src/cli.ts` passes
`human: !json`. `--human` asks for the default by name; `--json` wins over it.

Errors go to stderr with exit code 1. A command whose answer is itself a failure
(`doctor` with a failing check) prints its answer and also exits 1.

## The skill

There is no server to list the commands, so `skills/example-cli/SKILL.md` is how an
agent finds them. `tests/skill-commands.test.ts` checks every command and flag it
names against the real program. The build copies the skill into `dist/`, so the
npm package carries it.

## Generated files

`src/cli.ts` → `.usage.kdl` → `completions/`, `man/` and `docs/cli/`. `pnpm
artifacts`, run in the app, regenerates all of them. A test compares the spec with the program, and `pnpm
check:usage` compares the rest with the spec.

## Shared packages

| Package | From | Gives the app |
|---|---|---|
| `@george43g/cli-kit` | npm | program builder, colour, text or JSON |
| `@george43g/robustness` | npm | NDJSON logger with redaction; also retry, timeouts and rate limits when you need them |
| `@george43g/cli-usage` | npm, tests only | `.usage.kdl` from the commander program |
| `tsconfig`, `biome-config`, `vitest-config`, `build-config` | `packages/` | this repo's own config |

Upgrade a kit with `pnpm up @george43g/cli-kit`. Dependabot opens a pull request
when one has a new release.
