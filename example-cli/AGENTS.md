# example – Agent Guide

> `CLAUDE.md` is a symlink to this file. Edit `AGENTS.md`; it follows.

This repo was generated from `mcp-cli-starter-template` with `mcp-scaffold init`. Names and scopes are already substituted.

Start with [`HANDOFF.md`](HANDOFF.md), then [`docs/README.md`](docs/README.md) (the docs index) and [`docs/PROJECT_STATE.md`](docs/PROJECT_STATE.md).

## What this repo is

A Turborepo monorepo with one command-line tool, `example`, and the agent skill that teaches it. There is no server: an agent runs the command and reads its text, so nothing stays in memory between calls.

| Command | What it does |
|---|---|
| `example list [dir]` | Demo list: a folder's entries, one per line |
| `example noop --input <text>` | Demo: echo a string |
| `example doctor` | Check that this machine can run the tool |

## Workspace topology

```
apps/
  example/       # the tool; src/commands/ holds one file per command
packages/
  tsconfig/       # shared TypeScript configs
  biome-config/   # shared Biome config
  vitest-config/  # shared test preset with coverage
  build-config/   # build-identity stamp for the Vite build
skills/
  example/       # the skill: how agents learn the tool
```

`@george43g/cli-kit` (program builder, colour, output) and `@george43g/robustness` (logger, timeouts, retry) come from npm, not from `packages/`.

## Stack

Node.js 24 or newer, ESM only, pnpm 10 workspaces with Turborepo, Vite, Biome 2, Vitest, `commander`, Zod 4.

## Commands

| Command | Purpose |
|---|---|
| `pnpm install` / `pnpm build` | Install; build every workspace |
| `pnpm verify` | lint, docs, skills and test-project checks, typecheck, test, build |
| `pnpm test` / `pnpm typecheck` | Tests; `tsc -b` over the root solution |
| `pnpm lint` / `pnpm lint:fix` | Biome |
| `pnpm check:usage` | Completions, manpage and CLI docs match `.usage.kdl` |
| `pnpm check:docs` | Relative links, docs index, the `CLAUDE.md` symlink |
| `pnpm --filter @george43g/example artifacts` | Regenerate `.usage.kdl` and everything built from it |
| `pnpm --filter @george43g/example dev:cli list .` | Run a command from source |

## Rules

1. **One command, one file.** `src/commands/<name>.ts` holds a Zod input, `run(input, { signal })` that returns data, and a text form. `src/cli.ts` only wires them. Commander, stdout and exit codes stay out of command files, so a server added later can wrap the same `run`.
2. **Text is the default, piped or not.** cli-kit prints JSON whenever stdout is not a terminal unless told otherwise, and for an agent it never is. `src/cli.ts` passes `human: !json`; keep it. JSON costs an agent several times as many tokens.
3. **Keep lists short.** Give a list a limit, and say how many entries it left out and how to get them.
4. **The skill is the interface.** A command the skill does not name will not be used. Add every command to `skills/example/SKILL.md`, cheapest first. A test fails when the skill names a command or flag that does not exist.
5. **Stop when the signal says so.** Check `signal` inside long loops, and pass it to anything that takes one.
6. **Errors say what to do.** They go to stderr with exit code 1, and stdout stays empty.
7. **Log to files**, through `@george43g/robustness`, never with `console.log`. The logs are NDJSON; `example doctor` prints the folder. Never log a secret.
8. **No top-level `bin/` folder.** Claude's desktop app refuses a plugin that has one.

## Adding a command

1. Copy `apps/example/src/commands/noop.ts`; change the input, `run` and `text`.
2. Wire it in `src/cli.ts`.
3. Add it to the skill, with its cheapest form.
4. Run `pnpm --filter @george43g/example artifacts`, then `pnpm verify`.

## If something can't run a command

A phone, claude.ai or Claude Desktop has no shell. Only then add a server: `mcp-scaffold add-mcp-app <name>` puts one in `apps/<name>/`, beside the CLI.

## Env files

`.env`, then `.env.local`; the later one wins. Both are gitignored. `apps/example/.env.example` lists every variable the tool reads.

## CI and release

- `.github/workflows/ci.yml`: `pnpm verify`, `pnpm check:usage` and an npm pack dry run.
- `.github/workflows/readme-check.yml`: fails when `src/**` changed and the README did not. Bypass with `[skip-readme]`.
- `.github/workflows/release.yml`: semantic-release, off until you turn it on. See [docs/RELEASE.md](docs/RELEASE.md).
- `.github/dependabot.yml`: one pull request a week when a shared kit has a newer release.
