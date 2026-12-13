# MCP packaging: skills, plugins and the new protocol for every tool we build

## Status

`active` (2026-12-14). Research done and design proposed; nothing built yet. George said go on 2026-12-14: *"yes go ahead, either drive a subagent or a shadow or implementer session"*. The order he set: write the implementation plan, then a checkpoint, then he compacts this session, then build. Publishing mcp-kit 4.0 still needs his own yes.

- 2026-12-14: PR 151 (`f8f9d69`) moved skill sources into `skills/` here and in generated repos, which stage 3 needed, and gave `mcp-starter-architect` a `references/` folder, where stage 1's page goes.
- 2026-12-14: tooling-scout answered (bus query 6erEwNipLljF; `~/repos/tooling-scout/knowledge/mcp-plugin-packaging.md`). Decisions 2, 4 and 5 and stages 3 and 4 changed as a result.

- 2026-12-14: George's request: *"i want all these features somehow made easier or more available to all the mcp tools that we build by including commonly used code, structures or boilerplate in the libraries and packages we have to support them"*, and *"check for prior art or already existing solutions we can adopt rather than building our own"*. He left the route open: *"maybe its an update to global skills, or specific skills published from this repo"*.

## Goal

An MCP app built from this template gets the current standards by default, from the kits and the scaffolder:

1. Adding the server to a client that supports skills over MCP makes its skills appear.
2. A server meant for other people installs with its skills as a plugin, with one command, in Claude Code and Codex. Other clients read the same folder where they support the format.
3. Clients on the older protocol keep working.
4. An agent that owns an MCP server finds the guidance through a skill it already has.

Accepted when one real consumer passes 1 to 3 and its lead used only the skill to get there.

## Discoveries

Measured 2026-12-14 unless marked otherwise.

### The standards

| Standard | What it covers | State | For us |
|---|---|---|---|
| [Skills over MCP](https://modelcontextprotocol.io/seps/2640-skills-extension) (SEP-2640) | A server lists its skills and serves their files at `skill://` addresses | SEP is Final; the extension spec is labelled beta | Adopt, through the SDK |
| [Agent Plugins](https://agent-plugins.org/) 1.0.0 | One folder: `plugin.json`, `mcp.json`, `skills/` | 1.0.0 published, 1.1.0 is a working draft; 14 listed clients including Codex, Cursor and VS Code, but not Claude Code or opencode | Adopt 1.0.0 |
| [Claude Code plugin](https://code.claude.com/docs/en/plugins/manifest-reference) | `.claude-plugin/plugin.json` | Stable | Adopt, beside the portable files |
| [MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog) | No handshake or sessions; extensions; stricter OAuth | Current protocol revision | Adopt, through SDK v2 |
| [MCPB](https://github.com/modelcontextprotocol/mcpb) | One-click Claude Desktop bundle | Stable; the CLI ships schemas up to 0.4, our manifest is 0.3 | Fix ours: the bundle does not run (DEFERRED #3) |
| MCP registry `server.json` | Public directory entry | Schema 2025-12-11, as used by chrome-devtools-mcp | Only for a server George makes public |
| [Server cards](https://github.com/modelcontextprotocol/ext-server-card) | Discovery file for remote servers | Its README says experimental, "not an accepted or official MCP extension" | Skip for now |

### Firecrawl, the example George named

- Its server code serves skills with the official SDK (`src/skills.ts` in firecrawl/firecrawl-mcp-server), only on the 2026-07-28 protocol and only when that mode is switched on.
- The hosted server did **not** offer them to an anonymous probe: `server/discover` advertised the tasks extension only, and `skills/list` returned "Method not found". A signed-in session was not probed separately.
- It keeps a separate repository per client (Claude, Codex, Cursor, Grok, Hermes, Antigravity), and the Codex one carries a script that copies skills in from another repo. That is the duplication to avoid.
- `skill://` and `ui://` are addresses inside an MCP connection. They are not operating-system link handlers. The links that open an app to install a server are separate, such as Cursor's and VS Code's install links.

### What our own tools do today

- All our kits and apps use SDK v1 (`@modelcontextprotocol/sdk`). Its README promises fixes "for at least six months after the v2 release (2026-07-27)", so that promise can end from 2027-01-27.
- Claude Code loads skills from a server only over protocol 2026-07-28 (its troubleshooting table), in version 2.1.331 or later, and not in `claude -p` or the Agent SDK.
- up-bank-mcp already has a Claude Code plugin. No other repo of ours has one.

### Trials, in throwaway folders

| Trial | Result |
|---|---|
| Portable folder only, in Codex 0.177.4 | Plugin installs and the skill is copied in. MCP not judged: that run's `mcp.json` was invalid |
| Portable folder only, in Claude Code 2.1.346 | Skill loads; the MCP server and the manifest name are ignored |
| Portable files plus `.claude-plugin/plugin.json` | Claude Code and Codex both load the skill and the server |
| Portable folder, `grok plugin validate` | Valid, 1 skill folder. MCP not reported |
| SDK v2 `loadSkills()` over stdio | A v2 client negotiates the new protocol, lists the skill and reads it. A v1 client connects, calls the tool and sees the skill as an ordinary resource |
| Official codemod on a clone of this repo | Changes 11 files. mcp-kit's 115 tests pass; one type error (`RequestInfo`) and two marked spots remain |

tooling-scout's own trials the same day agree on Codex and Claude Code, and add:

- `claude plugin validate` passes even when the MCP server is ignored, so a check must also count the servers that load.
- In Claude Code, `.claude-plugin/plugin.json` can point at the portable file with `"mcpServers": "./mcp.json"`. It does not expand `${PLUGIN_ROOT}`, so a server file inside the plugin still needs its own Claude entry.
- The portable format bans variables in headers, so a plugin cannot carry a bearer token.
- `add-mcp` copies `Bearer ${TOKEN}` unchanged into every client. Codex sends it literally and opencode needs another syntax, so use it only for servers with OAuth or no login.

Not tried by either of us: Cursor, opencode, Claude Desktop, and Claude Code's live listing of a skill served over MCP.

## Decisions

1. **Adopt the official SDK v2 for skills, and write no protocol code.** `loadSkills("./skills").attach(server)` does the listing, digests and file reads. mcp-kit exposes it as an option that points at the app's `skills/` folder.
2. **Private, single-user servers get skills over MCP, not a plugin.** That covers nearly all of ours. A plugin install is a cached copy, so each edit needs a version bump, and a server listed in both a plugin and mcpsync is set up twice. A server gets a plugin when it is public or a second person installs it. The app's `skills/` folder is the only source either way.
3. **A skill must not show twice.** Claude Code's docs say to put each skill in the plugin or the server, not both. The server offers its skills by default, and the generated plugin starts it with an environment switch that turns them off.
4. **The plugin files are opt-in per app**: one small script writes them from `package.json`, because tooling-scout found no generator that covers our clients. CI checks them against the official schemas, with `claude plugin validate --strict`, and by counting loaded servers. Runner-up: rulesync (MIT), worth it only if we also ship commands, subagents or hooks; it does not write the manifests.
5. **Installing a bare server into many clients: use [`add-mcp`](https://github.com/neon-solutions/add-mcp)** (Apache-2.0, 652,000 downloads a week, supports opencode, Codex, Cursor and Grok), for servers with OAuth or no login. George's own machines stay on life-stack's mcpsync.
6. **Guidance goes into the global skill we already own, `mcp-starter-architect`**, as one reference page. SDK detail comes from the official skills `mcp-typescript-sdk-skills` and `mcp-typescript-sdk-upgrade-to-v2`, linked rather than rewritten.
7. **Auth: only remote servers need the OAuth parts.** Our servers are local, or HTTP with a bearer token on a private network. SDK v2 brings the current rules; add a template for them when the first remote server exists.

Rejected: one repository per client, as Firecrawl does; serving skills through our own `skill://` code on SDK v1, because Claude Code needs the new protocol anyway; server cards, until they are accepted.

## Stages

| # | Work | Publishes? |
|---|---|---|
| 1 | Add the packaging reference to `mcp-starter-architect`; do it with `skills-ownership-consolidation`, which edits the same skill | No |
| 2 | mcp-kit 4.0: SDK v2, old and new protocol from one entry point, `skills` option. Breaking, because `startStdio({ server })` must take a factory | Yes, George approves |
| 3 | Template: an opt-in script that writes the plugin files, and its CI check. The `skills/` folder is already there (PR 151) | No |
| 4 | Only when the first server is public or shared: a marketplace listing | George decides then |
| 5 | Repair the MCPB bundle (DEFERRED #3) by bundling dependencies into `dist/` | No |

Stage 2 comes before the rest of the template work because skills over MCP depend on it. The first consumer is recall, if its lead agrees.

## Implementation draft

**Not finished and not approved.** Findings and a draft order, saved 2026-12-14 before a compaction. This section outranks the copy in `~/.claude/plans/`. Grok (instance `mcp-cli-starter-template-grok`) writes the code in a worktree the lead creates; the lead reviews, reruns the gates, merges, and asks George before anything publishes.

### Findings (read from source or the SDK v2 docs on 2026-12-14)

**The kit**
- `packages/mcp-kit/src/transports/stdio.ts:31` `startStdio({ server, entrypoint })` installs our lifecycle handlers, then connects. SDK v2's `serveStdio(factory)` wants a factory and serves old clients by default.
- `packages/mcp-kit/src/transports/http.ts:91` `startHttpServer({ server, ... })` holds one server and one session transport for everyone. v2's `createMcpHandler(factory)` builds a fresh server per request and has no sessions; old clients are served that way by default. `toNodeHandler` from `@modelcontextprotocol/node` mounts it on plain `node:http`.
- v2's handler checks no token, Host or Origin. Our bearer check, 4 MB body limit and `/health` stay in front of it. Host and Origin checks are new; the SDK ships helpers for loopback binds.
- `tool-registry.ts:15-16,118-125` `ToolFilterContext` uses `authInfo`, `sessionId` and `requestInfo`. `RequestInfo` no longer exists in v2 and `sessionId` has no meaning on the new protocol.
- v2 puts nothing new on the wire unless a server is started through `serveStdio` or `createMcpHandler`.
- The codemod changed 11 files on a clone; mcp-kit's 115 tests then passed, with one type error (`RequestInfo`) and two marked spots (`testing.test.ts:154,158`).

**The template app and its scripts (not covered by the codemod)**
- `apps/example-repo-mcp/src/index.ts` builds one `Server` and passes it to both transports. It needs a `buildServer()` factory.
- `apps/example-repo-mcp/scripts/mcp-dev-proxy.ts:109-228` saves the old `initialize` handshake and replays it when the server restarts. New-protocol clients never send one. Check what a new client sees after a restart, including how it learns that tools changed.
- `apps/example-repo-mcp/scripts/stress-mcp.ts:471-507` asserts an `mcp-session-id` header, so the HTTP cases must change. The assertion count is quoted elsewhere (`pnpm check:stress-count`).
- `docs/HTTP_MODE.md:70` says sessions are stateful.
- Each of these has a byte-identical copy under `apps/scaffolder/src/phases/*/lib/`, plus regenerated `example/`.

**Release order**
- mcp-kit 3.0 is the precedent: PR #140 (`4efde48`) changed the kit and the template app together. The "Scaffolder E2E smoke" check was red on purpose, because generated repos install the kit from npm and the new version was not out yet. The release then fixed it. The implementer first simulated the post-release state with the packed kit.
- An intended major needs both `!` in the title and the breaking-change footer in the commit body.
- While the release runs, push nothing to `main`, or it publishes nothing. Check `npm view` afterwards.

**Consumers** (mcp-kit range today): recall `^3.2.0`, tapo `^3.2.0`, browser-tab-mcp and tmux-control-mcp `3.2.0`, telephony-mcp and up-bank-mcp `^2.0.0` (up-bank is offline). gmail-mcp and imsg-mcp don't use mcp-kit. Nobody moves until they edit their own range. Peer repos are read-only from here.

**Deadline:** SDK v1 is promised fixes "for at least six months after the v2 release (2026-07-27)".

### Draft build order (to be confirmed)

1. **Guidance page** in `skills/mcp-starter-architect/references/` on skills, plugins and the new protocol, linking the SDK's official skills. Publishes nothing, live at once through the global link.
2. **mcp-kit 4.0 and the template app, one PR**, in a worktree: v2 SDK, both protocols from one factory, a `skills` option built on `loadSkills()`, dev proxy and stress harness updated, tests with both an old and a new client. Merge only on George's yes.
3. **After the release:** confirm on npm, check `example/` resynced and CI is green.
4. **Trial consumer:** ask recall's lead to move, and confirm in a live Claude Code session that its skill appears.
5. **Later, separate PRs:** opt-in plugin files and their CI check; the MCPB repair (DEFERRED #3).

### Finish the plan

1. Read and verify Grok's `REPORT.md`.
2. Settle, with a small trial where it's cheap: does 4.0 accept a built server as well as a factory; what the dev proxy must do for new clients; what `ToolFilterContext` becomes; the shape of the `skills` option and the switch that turns it off.
3. Write the final steps with exact files, the task brief for Grok, and the verification section (`pnpm verify`, `pnpm stress`, packed-kit simulation, old and new client over stdio and HTTP, a live Claude Code check).
4. Replace this draft section with the final steps and bring them to George for approval. Then build.

## Validation

To be filled per stage. Each stage names the client it was run in, and a manifest that only validates does not count as working.

## Recovery

No code has changed. Before stage 2, consumers stay on mcp-kit 3.x, which keeps working with every current client we use. mcp-kit 4.0 is a major release, so no repo moves until it edits its own range.
