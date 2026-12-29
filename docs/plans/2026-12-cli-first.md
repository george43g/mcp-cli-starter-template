# CLI first: a server only when something needs one

## Status

`active`

- 2026-12-26: George asked for this in browser-tab-mcp's session (11:24Z). Plan written, guidance changed the same day. PR 1 goes to Grok next.
- 2026-12-26: PR 1 (`scaffold-cli-default`, `cli-agent-text-output`) merged as `8844cd9`. PR 3 (`scaffold-languages`) merged as `d8e071d`. PR 4 needs a kit release.
- 2026-12-30: PR 5 (`mcp-plugin-files`) merged as `1610925`, for the skill only. It works in Claude Code and Codex. The desktop apps wait on `app-plugin-trial-run`; a hosted server's address is `plugin-hosted-server`. Codex drops a symlinked skill without an error, so the plugin holds a copy, and Claude starts the servers of a plugin rooted at the repo, so it has its own folder.
- 2026-12-30: `app-plugin-trial-run` done in both desktop apps. A CLI-only plugin works in ChatGPT and not in the Claude app. Results are under "Plugins in the Claude and ChatGPT desktop apps".
- 2026-12-27: PR 3 (`scaffold-languages`) built, waiting for review.

His words, the part for this repo: *"i see almost no point in an MCP server running loopback - if there's no state, why have it use memory? it can simply be a cli tool at that point plus a skill to trigger it and show its most efficient use. and if the mcp can run elsewhere (like on a container), then a https endpoint and mcp makes sense, because mutliple machines and agent sessions can access it at all times - a lot of this wisdom should go back to @mcp-starter-template so that it updates its reccomendations in skills and adjusts its priorities and focus in the repo, ie, maybe the default mcp scaffolding should just be an online https server (generalise code from @mcp-gateway since it learned how to ppublish a real mcp container) and furthermore, it sholdnt even be on as a default option - just a CLI in a monorepo with best practices, a choice of languages (or a mix), the extra OIDC and other metadata that we see in the chatgpt.com add custom connector page - teach it how to ship plugins like EQStack did, and learn how to auto-configure them for tools using other provided official commands"*

## Goal

`mcp-scaffold init --name foo` gives a CLI and its skill in a monorepo, with no MCP code. A server is something you ask for, and then it is a hosted one.

**Accepted when:**

1. The default output has no `@modelcontextprotocol/*` and no `@george43g/mcp-kit` in its lockfile, and passes its own `verify`.
2. `--mcp stdio --tui` gives what `init` gives today.
3. A tool made with `--mcp hosted` runs behind mcp-gateway, and claude.ai or ChatGPT fills in its connect form from the address alone.
4. `--lang rust` and a TypeScript and Rust mix both build and pass in CI.
5. One command per client installs the tool's skill, and its server when it has one, using that client's own command.

## Which shape a tool gets

| The tool | Shape |
|---|---|
| Works on the machine it is run on, keeps nothing between calls | CLI and skill |
| Same, but holds real state (a browser connection, an index) | CLI and skill, talking to one small daemon |
| Used from several machines, or by a client with no shell (phone, claude.ai, ChatGPT) | Hosted server behind mcp-gateway, beside the CLI |
| A client needs MCP on the same machine and can't run a command, such as Claude Desktop | stdio server, asked for by name |

A server on localhost over HTTP isn't offered. It saves memory over stdio, but a CLI uses none between calls.

## Discoveries

- Measured by browser-tab-mcp, 2026-12-26, not re-run here: one Claude session holds about 6 processes and 70 MB for one stdio dev server. A CLI call takes about 170 ms to start. Our template's `health` took 174 ms here.
- **A CLI can cost more tokens than a server.** `browser-tab list` is 73 KB for 88 tabs, about 20k tokens, because it prints JSON whenever stdout is not a terminal, which is always for an agent. cli-kit does the same unless told otherwise: `resolveOutputMode({ human: true })` (`packages/cli-kit/src/output.ts`) gives text when piped, so the app can fix this with no kit release. tmux-control's 4 KB list, first reported as compact text, is JSON cut off mid-object: a bug, not an example (browser-tab-mcp's correction).
- Today's CLI needs mcp-kit even for `health`: every command goes through its dispatcher (`apps/example-repo-mcp/src/dispatcher.ts`). Dropping files from today's app can't meet acceptance 1.
- A template server can't run behind the gateway yet: `http-auth-behind-gateway`, `template-container-image`.
- mcp-gateway already serves the two public files a connect form reads (OAuth protected resource and authorization server). It has no OpenID file. That one is optional: Porkbun's form, the one George showed us, has none either. OpenAI's docs want it only for Enterprise domain rules, and ChatGPT linked to the gateway without it (mcp-gateway, 2026-12-26).
- Adding a server in ChatGPT's web form makes an app only. Its skill needs a packaged plugin that names the app's id (mcp-gateway, from the same docs; none built yet).
- **EQStack has no plugin** (eqstack confirmed, 2026-12-26). It ships an npm package with its skills inside, an MCPB bundle on each release, and `imsg setup --write claude|cursor`. up-bank-mcp has the only plugin we wrote, and it starts a local server.
  - Copy: skills in the npm package, and versions synced before packing, in the release job.
  - Don't copy: its setup command edits client config files by hand, and starts from an empty file when one doesn't parse, which drops every other server. Its MCPB bundle crashed in Claude Desktop, and Claude's directory no longer takes MCPB.
- Claude Desktop has no shell, so a CLI doesn't replace a server there. George uses imsg's server that way (eqstack).
- Official commands, read from each tool's `--help` on 2026-12-26: `claude plugin marketplace add` and `claude plugin install`; `codex plugin marketplace add` and `codex plugin add`; `grok plugin install`; and for a server address, `claude mcp add --transport http`, `codex mcp add --url`, `grok mcp add`, `opencode mcp add`. Cursor: not checked.

### Languages (`scaffold-languages`)

Read on 2026-12-26: wm-stack and fleet-ide are the fleet's Rust CLIs. Both use a Cargo workspace, `clap` with derive, a pinned toolchain, and `cargo fmt`, clippy with warnings as errors, and tests. wm-stack mixes Rust and TypeScript apps in one repo with pnpm and Turborepo. `clap_usage` (jdx, 5.0.0) turns a clap program into the same usage spec our TypeScript CLIs emit.

| `--lang` | What you get |
|---|---|
| `ts` (default) | Today's CLI, unchanged |
| `rust` | The same monorepo, with the tool written in Rust: same commands, same text and `--json` output, same usage files and skill |
| `both` | The TypeScript CLI `<name>`, plus a separate Rust CLI `<name>-rs` beside it |

- One repo shell for every choice: pnpm and Turborepo at the root, and each Rust app has a small `package.json` whose scripts call cargo, as `apps/rust-accel` does. A second, Cargo-only shell would double the docs, CI and checks we keep.
- `both` means two programs in one repo, as in wm-stack. Calling Rust from inside a TypeScript process stays with `apps/rust-accel`, which comes with `--mcp stdio`.
- `--mcp stdio` with `rust` or `both` is refused for now: our server kit is TypeScript. `add-mcp-app` adds a server later in either.
- Not covered yet: publishing Rust binaries. `cargo install --path` works; a release workflow waits for a real tool.

### Plugins in the Claude and ChatGPT desktop apps

George, 2026-12-26: *"sorry by plugin i meant the plugins that can be installed into the GUI claude and gpt apps as well"*. The table was read from the vendors' docs that day; the trial below it was run on 2026-12-30.

| | Claude app | ChatGPT desktop app |
|---|---|---|
| How a private plugin gets in | Plugins page: **Add marketplace** (a GitHub repo, private ones included) or **Upload plugin** (a zip) | `codex plugin marketplace add <owner/repo or folder>`, restart the app, then install it from the Plugins Directory |
| Manifest | `.claude-plugin/plugin.json` | root `plugin.json`; the older `.codex-plugin/plugin.json` still works |
| Where it then works | Chat, Cowork and Claude Code, through the account. A plugin installed with `claude plugin install` does not reach the app | ChatGPT and Codex |
| Skill | Loads everywhere, but can't run a tool installed on the Mac | Loads. One that runs local commands works only in threads that run locally, marked with `requires_local_executor` |
| Hosted server | Loads; George connects it once on the plugin's page | Registered once in ChatGPT's form; the plugin then names the `plugin_asdk_app…` id it gets |
| Local server | Ignored in chat; works in Cowork on this computer and in Claude Code | Allowed in a private plugin; public listing is for approved partners only |

- A top-level `bin/` folder makes Claude's chat and Cowork refuse the whole plugin, so the CLI is installed separately and never bundled.
- No documented command installs a plugin into the Claude app. That step stays a click.
- **Trial, 2026-12-30.** One plugin made by `scripts/plugin.mjs`. Its skill runs `uname -sm` and looks for `mcp-scaffold`, which is installed on the Mac:

  | Where | `uname -sm` | Found the tool |
  |---|---|---|
  | ChatGPT desktop 26.1218, a new chat in ChatGPT mode | `Darwin arm64` | Yes |
  | Claude app 20.3155, a new chat | `Linux x86_64`, Claude's cloud container | No |
  | Claude app, a new chat with a folder connected (what Cowork was) | `Linux aarch64`, a VM on the Mac | No |

  Codex had installed the plugin on 2026-12-27, before the ChatGPT app was last started. The Claude app took the zip through Plugins, Add, Upload plugin. Not tried: ChatGPT's Codex mode, and Claude's Add marketplace.
- So a CLI and a skill are enough for ChatGPT, Codex and Claude Code. A tool George wants in the Claude app needs a hosted server (`plugin-hosted-server`), or a local one when it only works on that Mac.

- One marketplace repo for all of George's tools would mean adding one address per app, once (browser-tab-mcp's proposal, 2026-12-26). A plugin added in the Claude app also reaches Claude Code.

#### Layout for a hosted server

mcp-gateway built the first one (2026-12-27, its commit `f16be97`, `plugins/notebooklm`). We read the files and `claude plugin validate --strict` passes here; the rest is its report. Generate this shape:

- `.claude-plugin/plugin.json` holds `mcpServers` inline: type `http` and the address, no headers.
- Root `plugin.json` uses the agent-plugins schema, and `extensions."com.openai".apps` points at `./.app.json`.
- `.app.json` holds the `plugin_asdk_app_…` id from ChatGPT's form. It belongs to one account, so the scaffolder asks for it and never invents it.
- No root `.mcp.json` or `mcp.json`: ChatGPT gets the server from `.app.json`, so a second file should list it twice. Reasoned from the docs, not tested.
- Two marketplace files at the repo root: `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json`.
- A check, like its `bin/plugin.py`: both manifests agree on name, version and description, the address is a real route, there are no headers and no `bin/`, both marketplaces list the plugin, and every file a skill names exists.
- The skill uses bare tool names, stays short (its own is 6 KB, the upstream one 84 KB), and says what a hosted server can't do: read local files, or save downloads on the user's machine.

Proven so far: the skill loads in Codex and Claude Code, and the tools appear in Codex. No tool call has completed yet, because `codex exec` can't approve one. A direct Codex entry for the same server was switched off for the test; with both on, expect duplicates. This hosted plugin has not been tried in either desktop app.

Its server sends no read-only or destructive hints, so an app can't tell a delete from a read. Ours already must: `tests/identity.test.ts` in every scaffolded server fails on a tool without them (`listingGaps`).

Sources: `claude.com/docs/plugins/overview`, `claude.com/docs/plugins/platform-support`, `developers.openai.com/plugins/build/plugins`, `developers.openai.com/plugins/deploy/desktop-only`.

## Decisions

| Question | Answer | Why |
|---|---|---|
| Flags | `--mcp none\|stdio\|hosted` (default `none`) and `--tui` (default off). `--no-tui` and `--no-http` are still accepted, and say they do nothing | George: "just a CLI" |
| CLI app source | A second, small canonical app, not a filtered copy of today's | Acceptance 1; a filter would leave mcp-kit in |
| Sharing code between CLI and server | Each command is one file: a Zod input, a `run(input, { signal })`, a text form. CLI and MCP tool both wrap it | Adding a server later must not mean rewriting commands |
| Languages | TypeScript, Rust, or both. Python and Go when a real tool asks | We already ship both, and the usage(1) CLI spec works for either |
| Agent output | The app asks cli-kit for text unless `--json` is given. cli-kit's own default stays | Tokens; and changing the kit's default would break existing scripts |
| What to take from mcp-gateway | The image, health and logging pattern goes in the scaffolder. Routing, sign-in, deploy and rollback stay there | Its decision record, items 1, 3 and 8. One gateway already serves every hosted tool, so a second copy has no user. mcp-gateway agrees. A gateway of its own only for a server that must live outside this one |
| Plugins | A plugin carries the skill, plus the server's address when hosted. No local server process unless asked for by name | It would bring back a process per session. The exception is a tool that only works on that Mac, used from Cowork or the ChatGPT desktop app, such as browser-tab |
| Existing tools | Not converted by us. Their owners get the table above | Their repos |

## Steps

| PR | Item | What | Publishes? |
|---|---|---|---|
| 0 | `cli-first-scaffold` | This plan and the skill's advice | No |
| 1 | `scaffold-cli-default` | The small CLI app, `--mcp none\|stdio`, `--tui`, the new default, a committed `example-cli/` beside `example/`, CI covering both outputs | No |
| 1 | `cli-agent-text-output` | Compact text by default in that app, and its skill names the command | No |
| 3 | `scaffold-languages` | `--lang ts\|rust\|both` | No |
| 4 | `http-auth-behind-gateway`, `template-container-image` | mcp-kit HTTP mode for the gateway, then `--mcp hosted` with a Dockerfile | mcp-kit, needs George's yes |
| 5 | `mcp-plugin-files` | One plugin folder that installs in the Claude and ChatGPT desktop apps as well as the CLIs, and one install command that calls each client's own and prints the clicks the Claude app needs. Trial first: one plugin in both apps | No |

`mcp-skills-uptake` gets no new tools while this lands: a tool that is about to lose its server doesn't need it upgraded. eqstack's upgrade is already built, so it finishes.

## Validation

PR 0: `pnpm check:docs`, `pnpm check:skills`, `pnpm check:stale-plans`.

## Recovery

Each PR stands alone. PR 1 changes the default and the skill's paragraph about it together. Nothing published changes before PR 4.
