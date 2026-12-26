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
pnpm --filter @george43g/example-cli dev:cli list . --limit 5
```

## Next decision

1. **Add your first command**: the steps are in [`AGENTS.md`](AGENTS.md#adding-a-command).
2. **Rewrite the skill** for it, `skills/example-cli/SKILL.md`, and delete the demo
   commands.
3. **Turn on releases** when you want to publish ([docs/RELEASE.md](docs/RELEASE.md)).

Record what you learn in [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md).
