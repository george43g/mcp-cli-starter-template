# Installing example-cli

For the person, or the agent helping them, who wants `example-cli` on a machine.

## You need

- Node.js 24 or newer (`node --version`)
- pnpm 10, only to install from source

## Install

Once it is published:

```bash
npm install -g @george43g/example-cli
```

From source:

```bash
git clone <repo-url>
cd <repo-name>
pnpm install
pnpm build
cd apps/example-cli && pnpm link --global
```

## Check it

```bash
example-cli doctor
example-cli noop --input "hi"
```

## Teach it to your agent

The skill names the command for each job. The npm package carries it in
`dist/skills/example-cli`; a clone has it in `skills/example-cli`. Link or copy that
folder into the folder your agent reads:

- Claude Code: `~/.claude/skills/example-cli`
- Codex, opencode and Cursor: `~/.agents/skills/example-cli`

## Settings

`example-cli` reads environment variables only.
`apps/example-cli/.env.example` lists them.

## Update

`npm install -g @george43g/example-cli@latest`, or `git pull && pnpm install && pnpm build`
in a clone.
