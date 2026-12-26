# Handoff

> Front door for a fresh agent or a returning you. Keep it current; the durable
> record is [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md).

## Where you are

A freshly generated Turborepo monorepo with one command-line tool, `example-cli`,
and its skill. It builds and passes its own tests as it stands. The map is
[`AGENTS.md`](AGENTS.md); the docs are indexed in [docs/README.md](docs/README.md).

## First steps

```bash
pnpm install
git add -A          # check:skills, part of verify, fails on untracked skills
pnpm verify
<!-- if:ts -->
pnpm --filter @george43g/example-cli dev:cli list . --limit 5
```
<!-- endif:ts -->
<!-- if:!ts -->
cargo run -p example-cli -- list . --limit 5
```
<!-- endif:!ts -->
<!-- if:both -->

The Rust twin: `cargo run -p example-cli-rs -- list . --limit 5`. Decide early whether you
keep both.
<!-- endif:both -->

## Next decision

1. **Add your first command**: the steps are in [`AGENTS.md`](AGENTS.md#adding-a-command).
2. **Rewrite the skill** for it, `skills/example-cli/SKILL.md`, and delete the demo
   commands.
<!-- if:ts -->
3. **Turn on releases** when you want to publish ([docs/RELEASE.md](docs/RELEASE.md)).
<!-- endif:ts -->

Record what you learn in [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md).
