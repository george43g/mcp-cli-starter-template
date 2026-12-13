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

## Validation

To be filled per stage. Each stage names the client it was run in, and a manifest that only validates does not count as working.

## Recovery

No code has changed. Before stage 2, consumers stay on mcp-kit 3.x, which keeps working with every current client we use. mcp-kit 4.0 is a major release, so no repo moves until it edits its own range.
