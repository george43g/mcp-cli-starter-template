# MCP packaging: skills, plugins and the new protocol for every tool we build

## Status

`active` (2026-12-14). Design and build plan approved by George; building. Publishing the kit (merging PR A) needs his own separate yes.

- 2026-12-14: PR 151 (`f8f9d69`) moved skill sources into `skills/` here and in generated repos, which stage 3 needed, and gave `mcp-starter-architect` a `references/` folder, where stage 1's page goes.
- 2026-12-14: tooling-scout answered (bus query 6erEwNipLljF; `~/repos/tooling-scout/knowledge/mcp-plugin-packaging.md`). Decisions 2, 4 and 5 and stages 3 and 4 changed as a result.

- 2026-12-14: George's request: *"i want all these features somehow made easier or more available to all the mcp tools that we build by including commonly used code, structures or boilerplate in the libraries and packages we have to support them"*, and *"check for prior art or already existing solutions we can adopt rather than building our own"*. He left the route open: *"maybe its an update to global skills, or specific skills published from this repo"*.

- 2026-12-14: research on client support, duplicates and logins: [`MCP_STANDARDS_2026-12.md`](../MCP_STANDARDS_2026-12.md).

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
| [Server cards](https://github.com/modelcontextprotocol/ext-server-card) | Discovery file for remote servers | Sources disagree (2026-12-14): MCP's site lists it as Beta, its README still says experimental and not official | Skip for now |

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
3. **A skill must not show twice.** Where an app can load a served skill it takes the server's copy, and the installed file stays for the other apps (George, 2026-12-15, `skill-server-first`). Claude Code's docs say to put each skill in the plugin or the server, not both. The server offers its skills by default, and the generated plugin starts it with an environment switch that turns them off.
4. **The plugin files are opt-in per app**: one small script writes them from `package.json`, because tooling-scout found no generator that covers our clients. CI checks them against the official schemas, with `claude plugin validate --strict`, and by counting loaded servers. Runner-up: rulesync (MIT), worth it only if we also ship commands, subagents or hooks; it does not write the manifests.
5. **Installing a bare server into many clients: use [`add-mcp`](https://github.com/neon-solutions/add-mcp)** (Apache-2.0, 652,000 downloads a week, supports opencode, Codex, Cursor and Grok), for servers with OAuth or no login. George's own machines stay on life-stack's mcpsync.
6. **Guidance goes into the global skill we already own, `mcp-starter-architect`**, as one reference page. SDK detail comes from the official skills `mcp-typescript-sdk-skills` and `mcp-typescript-sdk-upgrade-to-v2`, linked rather than rewritten.
7. **Auth: only remote servers need the OAuth parts.** Our servers are local, or HTTP with a bearer token on a private network. SDK v2 brings the current rules; add a template for them when the first remote server exists.

Rejected: one repository per client, as Firecrawl does; serving skills through our own `skill://` code on SDK v1, because Claude Code needs the new protocol anyway; server cards, until they are accepted.

## Stages

| # | Work | Publishes? |
|---|---|---|
| 1 | Add the packaging reference to `mcp-starter-architect`; do it with `skills-ownership-consolidation`, which edits the same skill | No |
| 2 | mcp-kit 3.x, additive: `createServer` serves the old and new protocol, with skills (see Build plan). 4.0 later drops the old SDK | Yes, George approves |
| 3 | Template: an opt-in script that writes the plugin files, and its CI check. The `skills/` folder is already there (PR 151) | No |
| 4 | Only when the first server is public or shared: a marketplace listing | George decides then |
| 5 | Repair the MCPB bundle (DEFERRED #3) by bundling dependencies into `dist/` | No |

Stage 2 comes before the rest of the template work because skills over MCP depend on it. The first consumer is recall, if its lead agrees.

## Build plan

Approved by George 2026-12-14. Where it differs from the decisions and stages above, this section wins.

### What changed since the approved design

**The kit release is now an ordinary 3.x update, not a breaking 4.0.** The old and new SDKs are separate npm packages, so the kit can carry both for a while:

- `startStdio({ server })` and `startHttpServer({ server })` stay exactly as they are.
- A new `createServer` option beside them serves both protocols.
- No consumer breaks, and no CI check has to be red on purpose.
- It follows our own rule: publish a kit API first, use it in the template second.

Cost: one extra SDK in every install until 4.0 removes the old one. 4.0 becomes a later, separate decision, once consumers have moved. The old SDK's promised support can end from 2027-01-27.

### Decisions settled

| Question | Answer | Why |
|---|---|---|
| Can callers still pass a built server? | Yes, through the old path, on the old protocol only. A built server is never wrapped in a factory | Grok said no for 4.0, because the SDK closes the first server it builds when a client falls back. That rules out wrapping, not keeping the old path |
| How does an app build its server? | New `createMcpServer({ name, version, instructions, registry, dispatch, includeDevOnly, resources, skills })` in the kit, returning the SDK's `McpServer` | The SDK attaches skills only to `McpServer`, and that collides with the resource handlers our apps set by hand. Most consumers also copy these ~30 lines |
| Which skills are served? | Only those the app names; the template names its own (`skills/example-repo`) | Repo-root `skills/` also holds maintainer skills, as in recall |
| How are skill files read? | Once at startup, into memory, with the SDK's `memorySkillFiles` | The SDK's folder loader returns an error for a file edited while the server runs. Rebuilding would break skills in every open session |
| Off switch | `MCP_DISABLE_SKILLS=1`, like today's `MCP_DISABLE_RESOURCES=1` | A plugin that bundles the same skill sets it, so the skill does not show twice |
| What do tool filters receive? | The same `ToolFilterContext`, filled from the new SDK's context | Nothing breaks; it can be reshaped in 4.0 |
| HTTP sessions | None on the new path; old clients are served per request | SDK default, and the trial worked without a session header |
| HTTP safety | Keep our token check and `/health`. Add the SDK's Origin check with an `allowedOrigins` option. No Host check | Requests without an Origin still pass. A Host check would refuse the reverse-proxy setup in `docs/HTTP_MODE.md`, and the token already blocks the attack it guards against |
| Closing stdin | Keep our handler | Grok suggested dropping it. It records the `stdin_eof` shutdown cause that the stress harness asserts |
| Dev proxy | No replay for new clients; add a test that proves it | Each new-protocol request carries its own version details, so a restarted server picks up from the next request |

**Trial, 2026-12-14** (SDK 2.5.0, in process over its HTTP handler): one factory with our own tool handlers, a fixed resource, a live resource list and a skill answered old and new requests correctly. Stdio was tried earlier with `loadSkills`. Claude Code's live listing is still untested.

### Steps

#### 1. Kit: additive release (PR A)

Files in `packages/mcp-kit/`:

- `src/create-server.ts` (new): `createMcpServer()`.
  - Tool handlers go on `mcp.server`, using the existing registry and dispatcher, and pass the abort signal and filter context through.
  - Attach skills first, then resources.
  - Resources keep the `ResourcesProvider` shape and reuse `buildResourcesHandler().onRead`. Entries that match a template are listed live (telephony's call list needs this); the rest are registered when the server is built.
- `src/skills.ts` (new): `loadSkillFolders(dirs)` reads the named folders and returns the SDK catalog. It logs a warning for a missing folder or an invalid skill, and never stops the server.
- `src/transports/stdio.ts`: accept `{ createServer, entrypoint }` through `serveStdio`, with the same lifecycle handlers. Register `handle.close()` as a cleanup. Call `serveStdio` in the same tick as the stdin handler, or early input is lost.
- `src/transports/http.ts`: accept `{ createServer, allowedOrigins }` through `createMcpHandler` and `toNodeHandler`. The SDK's own 4 MB limit replaces our body reader on this path.
- `package.json`: add `@modelcontextprotocol/server` pinned `~2.5.0` (the SDK marks `attach` experimental, so minors can change it) and `@modelcontextprotocol/node`. Add `@modelcontextprotocol/client` for tests.
- `README.md`: the new API and a short "move from `server` to `createServer`" section.
- Tests: old and new client, each over stdio and HTTP, covering tools, resources, skills and the off switch. Also a probe that falls back to the old protocol, Origin refused and allowed, and all existing tests unchanged.

#### 2. Template (PR B, stacked on A; merges after A is published)

- `apps/example-repo-mcp/src/index.ts`: export `buildMcpServer()` and pass it to both transports. `src/commands/http.ts` takes the factory.
- `src/skills.ts` (new) finds the skill in `dist/skills/` when built and in repo-root `skills/` when run from source. A small build script copies it into `dist/`, so npm and the Claude Desktop bundle carry it.
- `package.json`: the app no longer imports the old SDK in `src/`; it stays as a test dependency for the old-client test.
- `scripts/stress-mcp.ts`: drop the session-header assertion, add new-protocol and skills cases, then fix every quoted count (`pnpm check:stress-count`).
- `scripts/mcp-dev-proxy.ts`: comment, plus a restart test with a new client.
- Docs: `docs/HTTP_MODE.md`, `docs/internals/http-mode.mdx`, the stack lines in `AGENTS.md` and its template, `.env.example`.
- Guidance page `skills/mcp-starter-architect/references/mcp-packaging.md`: when to use skills over MCP or a plugin, how to move a server, and links to the SDK's official skills.
- Sync the `apps/scaffolder/src/phases/*/lib/` copies, add the new files to the scaffolder, and run `pnpm regen:example`.

#### 3. Prove it, then ask George to publish

A and B are both built and tested together before anything merges, including the live Claude Code check below. Then the lead asks George for **his yes to merge PR A, which publishes the kit**. While that release runs, nothing else is pushed to `main`. The lead confirms it with `npm view`, then rebase and merge PR B, which publishes nothing.

#### 4. First consumer

Ask recall's lead to move, using only the guidance page. Accepted when recall's skill appears in a live Claude Code session and an old client still works. The others are told it is available and move when they choose; up-bank is left alone.

#### 5. Later, separate PRs

Opt-in plugin files with their CI check, the Claude Desktop bundle repair (DEFERRED #3), and kit 4.0 without the old SDK.

### Who does what

- **Grok writes the code**, one PR at a time, as a contributor in worktrees the lead creates: `~/worktrees/mcp-cli-starter-template/mcp-kit-dual-protocol`, then `template-skills-over-mcp` beside it. It commits there and never pushes. The lead widens its working agreement before the first brief.
- **The lead** reviews every diff, reruns all checks, pushes, opens PRs and merges. Merging PR A waits for George's yes.

## Validation

1. `pnpm verify` and `pnpm stress` on each branch. `pnpm check:registry-boundary` is expected to fail on B until A is published, then must pass.
2. Old and new SDK clients against the built app, over stdio and HTTP.
3. Pack the kit, install it into a freshly scaffolded repo, then typecheck, test, build and stress it there.
4. Scaffold an existing 3.2-style app against the packed kit with no code changes: it must still pass. This proves the release is additive.
5. **Live Claude Code (2.1.331 or later), in a visible pane:** add the template server, confirm its skill is listed and loads, confirm `MCP_DISABLE_SKILLS=1` hides it, and confirm tools still work after a dev-proxy restart.
6. Startup time of the CLI before and after, since the kit now loads two SDKs. If it is noticeably slower, load the new SDK only when a server starts.

A manifest that only validates does not count as working. Results are added here as they are measured.

### Results

- 2026-12-14: mcp-kit 3.3.0 published (PR 153, `9e237fb`), approved by George the same day. A clean npm install exports the new functions. PR 154 then passed every check against it.
- 2026-12-14, checks 2 and 4 (kit, PR 153): old and new SDK clients pass over stdio and HTTP. The unmodified generated app passes typecheck, 83 tests, build and 15/15 stress on the packed kit.
- 2026-12-14, check 5 (template branch, Claude Code 2.1.346, interactive): `/mcp` shows protocol 2026-07-28 and "1 skill"; `/skills` lists `skilldemo:example-repo`; the skill loads and a tool answers. `MCP_DISABLE_SKILLS=1` hides it. After a dev-proxy restart (server pid 96281 became 7463) the same session kept using both.
- 2026-12-14, check 6: loading SDK v2 up front added about 33 ms to every CLI start, so the kit now loads it when a server starts.

## Recovery

- Claude Code does not show the skill in check 5: stop before publishing and bring George what was seen.
- A problem after the kit is published: consumers are unaffected until they pass `createServer`, so fix forward with a patch.
