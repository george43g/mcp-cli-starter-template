# Docs index

Start from the root [`AGENTS.md`](../AGENTS.md); load only what the task needs.

`pnpm check:docs` (part of `pnpm verify`) enforces this index: every top-level
`docs/*.md` must have a row here, every relative link must resolve, and the
`CLAUDE.md` symlink must stay intact.

| Doc | Read when |
|---|---|
| [PROJECT_STATE.md](PROJECT_STATE.md) | Getting oriented: what this repo is, why it is built this way, what is next |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Before changing how a command is built, printed or tested |
<!-- if:ts -->
| [RELEASE.md](RELEASE.md) | Turning on the semantic-release pipeline |
<!-- endif:ts -->
| [plans/README.md](plans/README.md) | Starting multi-hour or risky work: the checked-in ExecPlan convention |

The `.mdx` files plus `docs.json` are this tool's Mintlify site
(`introduction`, `installation`, `quickstart`, `surfaces/`, `internals/`).
