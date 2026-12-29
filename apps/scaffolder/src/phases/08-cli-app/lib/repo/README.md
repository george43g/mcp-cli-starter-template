# example-cli

**A command-line tool, and the skill that teaches it to an AI agent.**
<!-- if:both -->

It comes twice: `example-cli` in TypeScript and `example-cli-rs` in Rust, with the same
commands and output. Keep the one you want, or give each its own job.
<!-- endif:both -->

<!-- if:github-remote -->
[![CI](https://github.com/__GITHUB_SLUG__/actions/workflows/ci.yml/badge.svg)](https://github.com/__GITHUB_SLUG__/actions/workflows/ci.yml)
<!-- endif:github-remote -->
<!-- if:!github-remote -->
<!-- CI badge: this repo had no GitHub remote when it was generated. Once it does, add:
[![CI](https://github.com/<owner>/<repo>/actions/workflows/ci.yml/badge.svg)](https://github.com/<owner>/<repo>/actions/workflows/ci.yml) -->
<!-- endif:!github-remote -->
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
<!-- if:ts -->
[![Node.js >=24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](https://nodejs.org)
<!-- endif:ts -->

> **This README is a scaffold.** Edit it to say what your tool does.

## Install

<!-- if:ts -->
`@george43g/example-cli` is not on npm until you publish it
([docs/RELEASE.md](docs/RELEASE.md)). Until then, install from a clone:

```bash
mise trust . && mise install             # node and pnpm at the pinned versions
pnpm install && pnpm build
cd apps/example-cli && pnpm link --global   # puts `example-cli` on your PATH
```
<!-- endif:ts -->
<!-- if:!ts -->
From a clone:

```bash
mise trust . && mise install                        # Rust at the pinned version
cargo install --locked --path apps/example-cli      # puts `example-cli` on your PATH
```
<!-- endif:!ts -->
<!-- if:both -->

The Rust one, from the same clone:

```bash
cargo install --locked --path apps/example-cli-rs   # puts `example-cli-rs` on your PATH
```
<!-- endif:both -->

mise refuses to read a `mise.toml` it has not seen, so `mise trust` comes first.

<!-- if:ts -->
Once published: `npm install -g @george43g/example-cli`.
<!-- endif:ts -->
<!-- if:!ts -->
Working on the repo also needs Node.js 24 and pnpm, which run its checks:
`pnpm install && pnpm verify`. The tool itself needs neither.
<!-- endif:!ts -->

## Use

```bash
example-cli list . --limit 10        # compact text, piped or not
example-cli list . --json            # the same data as JSON
example-cli noop --input hi --upper  # demo command
example-cli doctor                   # can this machine run it?
```
<!-- if:both -->

`example-cli-rs` takes the same commands and flags.
<!-- endif:both -->

## The skill

`skills/example-cli/SKILL.md` tells an agent which command to run for each job.
Inside this repo every agent already sees it, through the links in
`.agents/skills/` and `.claude/skills/`. To use it from other repos too:

```bash
ln -s "$(pwd)/skills/example-cli" ~/.claude/skills/example-cli
ln -s "$(pwd)/skills/example-cli" ~/.agents/skills/example-cli
```
<!-- if:both -->

`skills/example-cli-rs` is the same for the Rust one.
<!-- endif:both -->

To let other people install it from the Claude or ChatGPT app, run
`pnpm plugin`. [`skills.md`](skills.md#as-a-plugin) says how it works.

## Docs

| File | What it covers |
|---|---|
| [`AGENTS.md`](AGENTS.md) | The agent guide (`CLAUDE.md` is a symlink to it) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How a command is built and how the pieces fit |
<!-- if:ts -->
| [`docs/RELEASE.md`](docs/RELEASE.md) | Turning on npm releases |
<!-- endif:ts -->
| [`apps/example-cli/README.md`](apps/example-cli/README.md) | The app: layout and adding a command |
<!-- if:both -->
| [`apps/example-cli-rs/README.md`](apps/example-cli-rs/README.md) | The same for the Rust app |
<!-- endif:both -->

## License

MIT
