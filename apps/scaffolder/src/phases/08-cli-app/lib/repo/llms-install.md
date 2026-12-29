# Installing example-cli

For the person, or the agent helping them, who wants `example-cli` on a machine.

## You need

<!-- if:ts -->
- Node.js 24 or newer (`node --version`)
- pnpm 10, only to install from source
<!-- endif:ts -->
<!-- if:!ts -->
- Rust, at the version `mise.toml` pins or newer (`cargo --version`)
<!-- endif:!ts -->
<!-- if:both -->
- For `example-cli-rs`: Rust, at the version `mise.toml` pins or newer
<!-- endif:both -->

## Install

<!-- if:ts -->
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
<!-- endif:ts -->
<!-- if:!ts -->
```bash
git clone <repo-url>
cd <repo-name>
cargo install --locked --path apps/example-cli
```
<!-- endif:!ts -->
<!-- if:both -->

`example-cli-rs`, the same tool in Rust, from the root of the same clone:

```bash
cargo install --locked --path apps/example-cli-rs
```
<!-- endif:both -->

## Check it

```bash
example-cli doctor
example-cli noop --input "hi"
```

## Teach it to your agent

<!-- if:ts -->
The skill names the command for each job. The npm package carries it in
`dist/skills/example-cli`; a clone has it in `skills/example-cli`. Link or copy that
folder into the folder your agent reads:
<!-- endif:ts -->
<!-- if:!ts -->
The skill names the command for each job. It is in `skills/example-cli`. Link or
copy that folder into the folder your agent reads:
<!-- endif:!ts -->

- Claude Code: `~/.claude/skills/example-cli`
- Codex, opencode and Cursor: `~/.agents/skills/example-cli`

When the repo has a `plugins/` folder, `pnpm plugin --install` installs the
skill as a plugin in Claude Code and Codex instead.

## Settings

<!-- if:ts -->
`example-cli` reads environment variables only.
`apps/example-cli/.env.example` lists them.
<!-- endif:ts -->
<!-- if:!ts -->
`example-cli` reads environment variables only.
`apps/example-cli/README.md` lists them.
<!-- endif:!ts -->
<!-- if:both -->
`apps/example-cli-rs/README.md` lists the ones `example-cli-rs` reads.
<!-- endif:both -->

## Update

<!-- if:ts -->
`npm install -g @george43g/example-cli@latest`, or `git pull && pnpm install && pnpm build`
in a clone.
<!-- endif:ts -->
<!-- if:!ts -->
`git pull`, then the `cargo install` line again.
<!-- endif:!ts -->
<!-- if:both -->
For `example-cli-rs`: `git pull`, then its `cargo install` line again.
<!-- endif:both -->
