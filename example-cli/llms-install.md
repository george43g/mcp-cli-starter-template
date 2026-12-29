# Installing example

For the person, or the agent helping them, who wants `example` on a machine.

## You need

- Node.js 24 or newer (`node --version`)
- pnpm 10, only to install from source

## Install

Once it is published:

```bash
npm install -g @george43g/example
```

From source:

```bash
git clone <repo-url>
cd <repo-name>
pnpm install
pnpm build
cd apps/example && pnpm link --global
```

## Check it

```bash
example doctor
example noop --input "hi"
```

## Teach it to your agent

The skill names the command for each job. The npm package carries it in
`dist/skills/example`; a clone has it in `skills/example`. Link or copy that
folder into the folder your agent reads:

- Claude Code: `~/.claude/skills/example`
- Codex, opencode and Cursor: `~/.agents/skills/example`

When the repo has a `plugins/` folder, `pnpm plugin --install` installs the
skill as a plugin in Claude Code and Codex instead.

## Settings

`example` reads environment variables only.
`apps/example/.env.example` lists them.

## Update

`npm install -g @george43g/example@latest`, or `git pull && pnpm install && pnpm build`
in a clone.
