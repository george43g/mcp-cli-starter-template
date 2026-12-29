# example

**A command-line tool, and the skill that teaches it to an AI agent.**

<!-- CI badge: this repo had no GitHub remote when it was generated. Once it does, add:
[![CI](https://github.com/<owner>/<repo>/actions/workflows/ci.yml/badge.svg)](https://github.com/<owner>/<repo>/actions/workflows/ci.yml) -->
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >=24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](https://nodejs.org)

> **This README is a scaffold.** Edit it to say what your tool does.

## Install

`@george43g/example` is not on npm until you publish it
([docs/RELEASE.md](docs/RELEASE.md)). Until then, install from a clone:

```bash
mise trust . && mise install             # node and pnpm at the pinned versions
pnpm install && pnpm build
cd apps/example && pnpm link --global   # puts `example` on your PATH
```

mise refuses to read a `mise.toml` it has not seen, so `mise trust` comes first.

Once published: `npm install -g @george43g/example`.

## Use

```bash
example list . --limit 10        # compact text, piped or not
example list . --json            # the same data as JSON
example noop --input hi --upper  # demo command
example doctor                   # can this machine run it?
```

## The skill

`skills/example/SKILL.md` tells an agent which command to run for each job.
Inside this repo every agent already sees it, through the links in
`.agents/skills/` and `.claude/skills/`. To use it from other repos too:

```bash
ln -s "$(pwd)/skills/example" ~/.claude/skills/example
ln -s "$(pwd)/skills/example" ~/.agents/skills/example
```

To let other people install it from the Claude or ChatGPT app, run
`pnpm plugin`. [`skills.md`](skills.md#as-a-plugin) says how it works.

## Docs

| File | What it covers |
|---|---|
| [`AGENTS.md`](AGENTS.md) | The agent guide (`CLAUDE.md` is a symlink to it) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How a command is built and how the pieces fit |
| [`docs/RELEASE.md`](docs/RELEASE.md) | Turning on npm releases |
| [`apps/example/README.md`](apps/example/README.md) | The app: layout and adding a command |

## License

MIT
