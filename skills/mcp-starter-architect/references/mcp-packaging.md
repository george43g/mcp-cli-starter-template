# Skills over MCP

For an agent that already owns an MCP server and wants the server's own skill to show up in a client. The kit does the protocol. This page is the move.

Official SDK detail, not copied here:

- [mcp-typescript-sdk-skills](https://github.com/modelcontextprotocol/typescript-sdk/tree/main/skills/mcp-typescript-sdk-skills)
- [mcp-typescript-sdk-upgrade-to-v2](https://github.com/modelcontextprotocol/typescript-sdk/tree/main/skills/mcp-typescript-sdk-upgrade-to-v2)

Kit versions: `npm view @george43g/mcp-kit version`. Do not write a version number into a consumer.

## Skills over MCP, or a plugin

Use skills over MCP when one person runs the server. Adding the server to a client that speaks the skills extension makes the skill appear. That is nearly every server we run.

Use a plugin when the server is public, or a second person installs it. A plugin is a cached copy: every skill edit needs a version bump. A server listed in both a plugin and the client's MCP config is set up twice.

The app's `skills/` folder is the only source either way. Do not put the same skill in the plugin and on the server. The generated plugin, when you add one later, starts the server with the off switch below.

## Which clients load a served skill

It is an open MCP extension, not a Claude feature, but support is young. On 2026-12-14: Claude Code (2.1.331 or later), Claude on the web, and VS Code (1.147 or later) load them. Codex, ChatGPT, Cursor and Grok do not; opencode has it behind a flag. Current list: [implementations](https://github.com/modelcontextprotocol/ext-skills/blob/main/docs/implementations.md). Clients without it still use your tools as before.

So do not delete an installed skill because the server now offers it.

## One copy per client

A client that has the skill as a file AND connects to the server lists it twice: `browser-tab` and `<server>:browser-tab`. They drift, too: the served copy changes only when the server restarts.

Before you move, look for the skill in `~/.claude/skills`, in the repo's `.claude/skills`, and in any plugin. If a client has the file, keep the file and set `MCP_DISABLE_SKILLS=1` on that client's server entry. Your own repo is the usual case: it links its skill, and its dev server offers the same one. The template's dev server entries set the switch already. Never serve a skill that is installed globally for another reason.

## Move from `server` to `createServer`

1. Keep `startStdio({ server })` and `startHttpServer({ server })` for any caller that already built a server. That path stays on the old protocol. Do not wrap that server in a factory. The SDK closes the first server it built when a client falls back.
2. Add a function, `buildMcpServer`, that returns `createMcpServer({ name, version, registry, dispatch, includeDevOnly, resources, skills })` from `@george43g/mcp-kit`.
3. Pass that function as `createServer` to `startStdio` and `startHttpServer`. The kit builds one server per connection, and per HTTP request.
4. Load skills once per process, not inside the factory body a second time. Call `loadSkillFolders` with the folders you name, and pass the catalog in. Name only this app's skill. A repo often has other skills that are for the people maintaining it.
5. Find the folder in `dist/skills/<name>` when the process is the built bundle, and in repo-root `skills/<name>` when it is run from source. Copy the folder into `dist/skills/` after the bundler runs, so npm and a desktop bundle carry it. If the folder sits outside the package, add it to the build task's inputs or the task will replay a stale `dist/`.
6. Drop the MCP SDK import from `src/`. Keep it as a devDependency if tests still speak as an old client.
7. Stop requiring `mcp-session-id`. An old client initializes and lists tools with the bearer token alone. `allowedOrigins` replaces the localhost set. Include `localhost` in the list if you still want it (for example `localhost,127.0.0.1`). Absent, localhost Origins are allowed.

## Check it in Claude Code

Use Claude Code 2.1.331 or later. `claude -p` and the Agent SDK do not load skills from a server.

`/mcp`, then open the server. It shows `Protocol: 2026-07-28` and `1 skill`. `/skills` lists the skill as `<server name>:<skill name>`, marked `mcp`. Opening it shows the text of `SKILL.md`. Then call a tool, so you know the old work still runs.

If the protocol line shows an older date, the server is still on the old path (`startStdio({ server })`), not the factory.

An old client, one that only speaks the 2025 protocol, must still initialize and list tools.

## Off switch

`MCP_DISABLE_SKILLS=1`. The server starts, tools work, and the skill is not offered. Same shape as `MCP_DISABLE_RESOURCES=1`.

## Traps

- A throw from your resource `list()` must not take the tools down. The kit logs that and continues. Do not catch it yourself in a way that skips tool registration.
- `close()` on the HTTP handle ends the protocol handler before the socket. Do not reverse that: a held `subscriptions/listen` stream will keep the process up.
- The dev proxy replays `initialize` for an old client. A new-protocol request already carries its version, so the proxy does not replay one. If a call after a restart fails, say what you saw. Do not add a second replay.
- Two copies of one skill, one from the server and one from a plugin, show up twice. Turn the server copy off in the plugin's launch env.
- The factory runs per request. Anything you read from disk on every call belongs outside it, loaded once.
- Over HTTP, a 2025-protocol client can no longer cancel a running tool by message, because there are no sessions. Closing the connection still cancels it, and so does the tool timeout. If such a client matters to you, keep it on `startHttpServer({ server })`.
- Editing a skill needs a server restart. The files are read once at startup.
