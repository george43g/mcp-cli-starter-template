# Skills over MCP

**Check first that the server should exist.** A tool that works on the user's own machine and keeps nothing between calls should be a CLI and a skill: see "First: does it need a server?" in [SKILL.md](../SKILL.md). Don't move a server you are about to drop.

For an agent that already owns an MCP server and wants the server's own skill to show up in a client. The kit does the protocol. This page is the move.

Official SDK detail, not copied here:

- [mcp-typescript-sdk-skills](https://github.com/modelcontextprotocol/typescript-sdk/tree/main/skills/mcp-typescript-sdk-skills)
- [mcp-typescript-sdk-upgrade-to-v2](https://github.com/modelcontextprotocol/typescript-sdk/tree/main/skills/mcp-typescript-sdk-upgrade-to-v2)

To host a server on the internet, read [deploy-behind-gateway.md](deploy-behind-gateway.md).

Kit versions: `npm view @george43g/mcp-kit version`. Do not write a version number into a consumer.

## Skills over MCP, or a plugin

Use skills over MCP when one person runs the server. Adding the server to a client that speaks the skills extension makes the skill appear. That is nearly every server we run.

Use a plugin when the server is public, or a second person installs it. `pnpm plugin` in a generated repo writes one from the skill, with no version in it, so an update follows the commit. A plugin that does carry a version needs a bump for every skill edit. A server listed in both a plugin and the client's MCP config is set up twice.

The app's `skills/` folder is the only source either way. Do not put the same skill in the plugin and on the server. The generated plugin carries only the skill. If you add a local server to one, start it with the off switch below.

A plugin whose skill runs a local command works in Claude Code, Codex and the ChatGPT desktop app. It does not work in the Claude app: the skill loads, but commands run in a Linux container or VM that can't see the Mac's tools, even with a folder connected (tried 2026-12-30). A tool that must work there needs a hosted server.

## Which clients load a served skill

It is an open MCP extension, not a Claude feature, but support is young. On 2026-12-14: Claude Code (2.1.331 or later), Claude on the web, and VS Code (1.147 or later) load them. Codex, ChatGPT, Cursor and Grok do not; opencode has it behind a flag. Current list: [implementations](https://github.com/modelcontextprotocol/ext-skills/blob/main/docs/implementations.md). Clients without it still use your tools as before.

So the installed file still has a job: it serves the apps that can't load the server's copy.

## One copy per client: the server's

George's rule, 2026-12-15: **where an app can load a served skill, it takes the skill from the server.** The installed file stays only for apps that can't (Codex, Cursor, Grok, opencode). The served copy always matches the tools it describes, and connecting the server is all the setup there is.

A client with both lists the skill twice: `browser-tab` and `<server>:browser-tab`. Claude Code reads files from `~/.claude/skills`; the other agents read `~/.agents/skills`. So the first link goes and the second stays, in this order:

1. Move the server and see the skill load in a live Claude Code session (below). Two copies show for a while; that is expected.
2. Then have the `~/.claude/skills` link removed. Global links are written by fleet-stack's `link-skills` from `external.conf`, so ask fleet-stack; a link deleted by hand comes back. Never remove it before step 1 passes, or Claude Code has no skill at all.

**Check first that the server is connected everywhere the file is used today.** Look at the global and per-project servers in `~/.claude.json`. A server that is only in its own repo's `.mcp.json` gives its skill to that repo alone, so removing the file takes the skill from every other session. Then keep the file.

Check too that nobody needs the skill in `claude -p`, the Agent SDK, a cloud session or GitHub Actions. Those don't load served skills. They keep the tools and lose the skill.

**Exceptions:**

- **A skill that isn't about the server's tools** stays an installed file, and the server does not offer it. `humans` in imsg-mcp is one.
- **A skill people use without the server connected**, usually because it also teaches a command line, keeps its file. The server still offers it, for anyone who connects only the server. Where one client has both, set `MCP_DISABLE_SKILLS=1` on that server entry. `browser-tab` is one: its server is connected only in its own repo, and every other session uses the CLI.
- **Your own repo, for now.** It links its skill in `.claude/skills`, so the template's dev server entries set `MCP_DISABLE_SKILLS=1`. Leave that as stamped: `link-repo-skills --check` fails a repo without the Claude link. mcp-cli-starter-template item `own-repo-skill-from-server` tracks turning it round.

## First, check the skill is written

A scaffolded `SKILL.md` opens with an "AI AGENT INSTRUCTIONS" block that tells its reader to rewrite the file. Served as it is, every connected agent gets that instruction. Rewrite the skill for your real tools and delete the block before you offer it. The template's `src/skills.ts` does not offer a skill that still has the block.

The frontmatter must be strict YAML. An unquoted `: ` inside `description` is enough to break it, and the kit then skips the skill with only a warning in the log. Quote the description. The template's `tests/skills.test.ts` loads the app's real folder and fails when a written skill does not load; copy that test.

## Files to copy

From `apps/example-repo-mcp/` in mcp-cli-starter-template, renamed for your app:

| File | What it does |
|---|---|
| `src/skills.ts` | Finds the skill, loads it once, refuses the placeholder |
| `src/identity.ts` | The server's title, description, website and icon, and the resource scheme |
| `scripts/copy-app-skill.mjs` | Copies the skill into `dist/`; add it after `vite build` in `build:ts` |
| `scripts/mcp-dev-proxy.ts` | Exits with its host, and works with new clients |
| `tests/protocol-clients.test.ts`, `tests/skills.test.ts`, `tests/copy-app-skill.test.ts`, `tests/mcp-dev-proxy.test.ts` | Old and new clients, and the three files above |

Also copy the HTTP cases of `scripts/stress-mcp.ts`. Add `@modelcontextprotocol/client` as a devDependency. If your build bundles the kit into your app but leaves the MCP SDK outside, also add `@modelcontextprotocol/server` to your own `dependencies`; the template leaves both outside, so it doesn't need to. In `turbo.json`, `build` needs `$TURBO_ROOT$/skills/**` as an input, and `test` needs `scripts/**`, or both replay stale results.

## Move from `server` to `createServer`

1. Keep `startStdio({ server })` and `startHttpServer({ server })` for any caller that already built a server. That path stays on the old protocol. Do not wrap that server in a factory. The SDK closes the first server it built when a client falls back.
2. Add a function, `buildMcpServer`, that returns `createMcpServer({ name, version, registry, dispatch, includeDevOnly, resources, skills })` from `@george43g/mcp-kit`.
3. Pass that function as `createServer` to `startStdio` and `startHttpServer`. The kit builds one server per connection, and per HTTP request.
4. Load skills once per process, not inside the factory body a second time. Call `loadSkillFolders` with the folders you name, and pass the catalog in. Name only this app's skill. A repo often has other skills that are for the people maintaining it.
5. Find the folder in `dist/skills/<name>` when the process is the built bundle, and in repo-root `skills/<name>` when it is run from source. Copy the folder into `dist/skills/` after the bundler runs, so npm and a desktop bundle carry it. If the folder sits outside the package, add it to the build task's inputs or the task will replay a stale `dist/`.
6. Drop the MCP SDK import from `src/`. Keep it as a devDependency if tests still speak as an old client.
7. Stop requiring `mcp-session-id`. An old client initializes and lists tools with the bearer token alone. `allowedOrigins` replaces the localhost set. Include `localhost` in the list if you still want it (for example `localhost,127.0.0.1`). Absent, localhost Origins are allowed.

## Names, icons and addresses (mcp-kit 3.4.0 and later)

An app draws a server's name, logo and resource browser from standard fields. Pass them and both protocol eras send them; leave them out and nothing changes.

- `createMcpServer` takes `title`, `description`, `websiteUrl` and `icons`. Copy the template's `src/identity.ts` and the `homepage` lines of `src/meta.ts`: the title and description come from `package.json`, the website from `homepage` or `repository`, and the icon is a letter on a colour made from the bin name. Replace `APP_ICON` with your own `https:` or `data:` picture.
- Each resource takes `title`, `icons`, `size` and `annotations`. Give every one a `title`, a `description` and its `mimeType`.
- Addresses are `<tool>://<group>/<item>`, such as `recall://server/health`, so a browser can draw folders. Keep answering the old address in `read()`: since 3.4.0 a client can read an address you no longer list.
- `listingGaps` from `@george43g/mcp-kit/testing` lists what is still missing. The template's `tests/identity.test.ts` runs it on what a real client receives.

## Check it in Claude Code

Use Claude Code 2.1.331 or later. `claude -p` and the Agent SDK do not load skills from a server.

`/mcp`, then open the server. It shows `Protocol: 2026-07-28` and `1 skill`. `/skills` lists the skill as `<server name>:<skill name>`, marked `mcp`. Opening it shows the text of `SKILL.md`. Then call a tool, so you know the old work still runs.

The resource count goes up by one. That is the skill's own file, not a bug.

**No skill? Read the protocol line first.**

| `/mcp` shows | Cause | Fix |
|---|---|---|
| `Protocol: 2026-07-28`, no skill | Not written yet, switched off, or not in `dist/skills/` | Read the server's log for `skill_` and `skills_` warnings |
| No `Protocol` line | Claude Code used the old protocol. Either the server is still on `startStdio({ server })`, or it started too slowly | See below |

**A slow start loses the skill, with no error.** Claude Code gives a starting stdio server about 3 seconds to answer, then falls back to the old protocol, which has no skills. recall measured it with delayed copies of one server: 2.7 s kept the skill, 3.4 s lost it. A busy Mac or a dev proxy can be enough. Reconnect from `/mcp` and it comes back. To confirm, look in `~/Library/Caches/claude-cli-nodejs/<project>/mcp-logs-<server>/` for "answered the server/discover probe after its bound". Point clients at the built `dist/cli.js`, not at `tsx` or `pnpm`, and do no slow work before the server starts.

An old client, one that only speaks the 2025 protocol, must still initialize and list tools.

## Off switch

`MCP_DISABLE_SKILLS=1`. The server starts, tools work, and the skill is not offered. Same shape as `MCP_DISABLE_RESOURCES=1`.

## Traps

- On mcp-kit 3.3.0, `createServer` let a client read only listed addresses; any other address your `read()` answered returned "not found". Use 3.4.0 or later.
- Clients check a resource list as one value. On 3.3.0 one bad `lastModified`, `size` or `priority` hid every resource; 3.4.0 drops the bad field and logs `resource_field_dropped`. Write times with `new Date(ms).toISOString()`.

- A throw from your resource `list()` must not take the tools down. The kit logs that and continues. Do not catch it yourself in a way that skips tool registration.
- `close()` on the HTTP handle ends the protocol handler before the socket. Do not reverse that: a held `subscriptions/listen` stream will keep the process up.
- The dev proxy replays `initialize` for an old client. A new-protocol request already carries its version, so the proxy does not replay one. If a call after a restart fails, say what you saw. Do not add a second replay.
- Two copies of one skill, one from the server and one from a plugin, show up twice. Turn the server copy off in the plugin's launch env.
- The factory runs per request. Anything you read from disk on every call belongs outside it, loaded once.
- Over HTTP, a 2025-protocol client can no longer cancel a running tool by message, because there are no sessions. Closing the connection still cancels it, and so does the tool timeout. If such a client matters to you, keep it on `startHttpServer({ server })`.
- Editing a skill needs a server restart. The files are read once at startup.
