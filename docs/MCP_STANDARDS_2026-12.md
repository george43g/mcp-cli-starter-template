# MCP standards: who supports what, where we stand, what to do

Researched 2026-12-14 for George. It answers three questions: do skills over MCP work only in Claude Code, how do we avoid listing a skill twice, and what makes a "connect" form fill itself in. It feeds `docs/plans/2026-12-mcp-packaging.md`.

## Short answers

1. **Skills over MCP is an open standard, not a Claude feature, but few apps read it yet.** Claude Code, Claude on the web and VS Code do. Codex, ChatGPT, Cursor and Grok do not.
2. **The server supplies the skill wherever the app can load it.** George decided this on 2026-12-15. Having the server connected brings its skill, always at the matching version. The installed file stays only for apps that can't load served skills yet: Codex, Cursor, Grok and opencode.
3. **The form filled itself in from two small public JSON files.** Any server can publish them. They only matter for a server on the internet with a login; none of ours is one today.
4. **OIDC** is the "who is this person" part of sign-in. OAuth says "this app may act for you"; OIDC adds "and you are george@…". Porkbun doesn't publish it, which is why that box was greyed out. It is optional.

## Who loads skills from a server

| App | Today | Source |
|---|---|---|
| Claude Code, terminal and editor | Yes, beta, 2.1.331 or later. Not in `claude -p`, cloud sessions, GitHub Actions or the Agent SDK | [docs](https://code.claude.com/docs/en/mcp#use-skills-from-mcp-servers); we tested it live |
| Claude on the web | Yes, beta, for connectors | [working group list](https://github.com/modelcontextprotocol/ext-skills/blob/main/docs/implementations.md) |
| VS Code with Copilot | Yes, on by default from 1.147. George has 1.132 | [release notes](https://code.visualstudio.com/updates/v1_147) |
| ChatGPT and Codex | No. Planned; an earlier import feature was withdrawn in November 2026 | working group list |
| opencode | Not yet. In progress, behind a flag | working group list |
| Goose, Warp | No. Planned; requested | working group list |
| Cursor, Grok, Gemini CLI | No sign of support in that list; Cursor's MCP page doesn't mention it | working group list, [Cursor docs](https://cursor.com/docs/mcp) |

The standard is final, while the extension is still labelled beta. The [official support table](https://modelcontextprotocol.io/extensions/client-matrix) is out of date and leaves Claude Code blank, so use the working group list.

An app that doesn't support it loses nothing: the server's tools work as before.

A served skill also does less than an installed one. Claude Code ignores its `allowed-tools`, `hooks` and `model` settings, and does not run its `!` commands.

## Duplicates

Claude Code lists both copies: `browser-tab`, and `<server>:browser-tab`. Its docs say to [put each skill in one place](https://code.claude.com/docs/en/mcp#choose-between-plugin-skills-and-mcp-skills). They prefer an installed copy when the skill is the same for every user; we chose the server's copy because it can't drift from the tools it describes.

| Where | Duplicate after the move, if nothing else changes? |
|---|---|
| browser-tab-mcp | Only in its own repo, the one place its server is connected. The file stays, and the dev entry switches the served copy off |
| This repo, and every repo made from the template | No. PR 154 switches the skill off in the dev server, because the repo links it as a file. That is the old rule; `own-repo-skill-from-server` turns it round |
| up-bank-mcp (offline) | Likely. Its plugin carries both the server and the repo's skill |
| imsg-mcp | Not if it serves only `imsg-mcp`. It must not serve `humans`, which is global |
| recall, tmux-control-mcp | No. They have a skill that is not installed anywhere |
| tapo | Possible, for work inside that app: its skill is staged but not on main yet (life-stack, 2026-12-14) |
| telephony-mcp, gmail-mcp | No. They have no skill to serve yet |

**Rule: the server wins where the app can load its skill** (George, 2026-12-15, `skill-server-first`). It replaces this report's first advice, "the installed file wins", which he turned down. Claude Code reads files from `~/.claude/skills` and the other agents from `~/.agents/skills`, so the first link can go while the second stays. When an app learns to load served skills, its file goes too.

The order matters, because removing the file first leaves Claude Code with no skill:

1. The tool moves to `createServer` and its skill shows in a live Claude Code session.
2. Its server is connected everywhere the file is used today. If not, the file stays.
3. Its `~/.claude/skills` link goes. fleet-stack's linker has to learn "other apps only" first.

What it costs: `claude -p`, the Agent SDK, cloud sessions and GitHub Actions don't load served skills, so those runs lose the skill and keep the tools. A session that isn't connected to the server doesn't get the skill either, which is the point: no tool, no skill.

**No installed skill meets step 2 today.** `browser-tab` was the one candidate, but its server is connected only in its own repo. Everywhere else agents use its command line and need the file (browser-tab-mcp, checked 2026-12-15). So its file stays, and its server offers the skill to anyone who connects only the server. A skill that isn't about a server's tools, such as `humans`, is never served.

## How the form fills itself in

The screenshot is ChatGPT's "Add custom MCP server". Given only `https://mcp.porkbun.com/mcp`, it reads (checked live):

| File on Porkbun's site | Fills in |
|---|---|
| `/.well-known/oauth-protected-resource` | Resource, and which site handles login |
| `/.well-known/oauth-authorization-server` on that site | Auth URL, Token URL, Registration URL |
| `/.well-known/openid-configuration` | The OpenID section. Porkbun returns "not found" |

The other half is how an app introduces itself to the login service:

- **Client ID Metadata Documents (CIMD):** the app's ID is a web address describing it. The current standard prefers this.
- **Dynamic registration (the "Registration URL"):** the app signs itself up. Now [deprecated](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration), still widely used. Porkbun offers both, and so should we.

**Google can't be that login service directly.** Its own metadata offers neither method (checked live). The usual shape is a small login service of ours in the middle, which sends people to "Sign in with Google". That needs one app registered in Google Cloud, set up once by George.

| Login service | Fits when | Evidence |
|---|---|---|
| [Cloudflare's OAuth library](https://github.com/cloudflare/workers-oauth-provider) | The server runs on Cloudflare. Follows the 2026-07-28 rules and documents Google sign-in. MIT | docs read, not tried |
| [Better Auth](https://www.better-auth.com/docs/plugins/mcp) | We run our own Node server. Has an MCP plugin, CIMD and OIDC. MIT | docs read, not tried |
| [WorkOS AuthKit](https://workos.com/docs/authkit/mcp) | We want someone else to run it. CIMD is off until enabled | docs read, not tried |

Leaning to Cloudflare for a first public server, because there is least to run. Choose when that server exists, with tooling-scout and security-reviewer.

Our kit's side is small. The official SDK already checks tokens and publishes the first file; we would expose it as an option.

**Gmail is the hard case.** Google says an app that stores or sends [restricted Gmail data](https://developers.google.com/workspace/gmail/api/auth/scopes) through servers must pass a security assessment. A copy that runs on the user's own machine avoids the server part.

## How an app draws a server's resource browser

George asked what makes the "MCP Resources" window in llama.cpp's chat page look the way it does (2026-12-14). It uses no special markup. A server lists read-only items, and the app draws them from standard fields.

| On screen | Field |
|---|---|
| Folders | The path in the item's address: `exa://agent/schema-templates` is agent › Schema Templates |
| Item name | `title`, or else the end of the address |
| Icon beside it | `mimeType` |
| Grey line under it | `description` |
| Server logo | `icons` in the server's own details. That app loads only `https:` and `data:` addresses |
| "5 templates" | Addresses with a blank to fill in, such as `example-repo://logs/recent/{n}` |

**We have** listing, reading, templates, and the fields an app draws: a server's title, description, website and icon, and an item's `title`, `description`, `mimeType`, `icons`, `size` and `annotations`. SDK v2 sends them when given (checked 2026-12-15). The template sends a website only when `package.json` already names one.

**Standard to meet:** the Resources section of MCP 2026-07-28, plus these rules of ours:

1. Addresses are `<tool>://<group>/<item>`, for example `example-repo://server/health`. `skill://` is for skills only. The template lists `example-repo://server/health` and `example-repo://logs/recent/{n}`. `health://` and `logs://recent/<n>` still read, and are not listed, so older callers keep working for a while.
2. Every item has a `title`, a `description` and the right `mimeType`.
3. Every server has a title, description, website and icon.
4. Describe a JSON item's layout in its `description`. MCP has no schema field for resources; tools have `outputSchema`, which we already use.

## Getting listed

| Place | Accepts | Needs |
|---|---|---|
| [Claude directory](https://claude.com/docs/connectors/building/submission) | Internet servers, or a plugin for local ones. **No longer accepts MCPB bundles** | `title` and read-only/destructive hints on every tool, privacy policy, icon, docs |
| [ChatGPT and Codex directory](https://developers.openai.com/plugins/deploy/submission) | A plugin ZIP with servers, skills or both | Verified identity, domain check for a server |
| [Official MCP registry](https://modelcontextprotocol.io/registry/authentication) | `server.json`, named by GitHub account or domain | Still a preview |

This weakens the case for repairing our MCPB bundle (DEFERRED #3): a local tool now reaches Claude's directory as a plugin.

## Where our tools stand

| Tool | New protocol | Serves skill | Installable package | Login | Reachable from the internet |
|---|---|---|---|---|---|
| Template and kit | Yes: kit published, template in PR 154 | Yes | MCPB, broken | Fixed token | No |
| recall | No | No | MCPB | Fixed token | No |
| browser-tab-mcp | No | No | MCPB | None, local | No |
| tmux-control-mcp | No | No | MCPB | Fixed token | No |
| tapo, telephony-mcp | No | No | None | None, local | No |
| gmail-mcp | No | No | On npm | Google, on the user's machine; fixed token over HTTP | No |
| imsg-mcp | No | No | On npm, MCPB | None, local | No |
| up-bank-mcp (offline) | No | No | Claude plugin, MCPB | Fixed token | No |

Read from each repo's files, not by running them. In short, adoption is zero outside this repo. Moving to the kit's `createServer` closes the first two columns for each tool.

Most of these control George's own Mac, so the internet form will never fit them. A plugin will.

## Recommended actions

| # | Item | What | When |
|---|---|---|---|
| 1 | `skill-server-first` | Claude Code takes a tool's skill from its server; the file stays for the other apps | Decided 2026-12-15. Applied to each tool after it moves |
| 2 | `mcp-skill-dup-dev-server` | Template's dev server entry sets the off switch, so a generated repo doesn't list its own skill twice | Done in PR 154 |
| 3 | `mcp-server-identity` | Kit passes title, description, icon and website for the server, and title, icon, size and annotations for each resource; every tool has a `title`; the template's addresses get a path | Done: mcp-kit 3.4.0 (PR 158) and the template (PR 159) |
| 4 | `mcp-conformance-ci` | Run the [official conformance tests](https://github.com/modelcontextprotocol/conformance) on the kit and the template | Built: `pnpm conformance`, in CI |
| 5 | `mcp-plugin-files` | The script that writes plugin files, proven on one public, local, no-login tool. browser-tab-mcp fits: its repo is public | After recall's trial |
| 6 | `mcpb-keep-or-drop` | Drop the MCPB repair in favour of plugins? | With 5 |
| 7 | `mcp-remote-login` | Internet logins (OAuth) live only in the mcp-gateway Worker, in front of every server; our servers deploy behind it. A kit option only if a server must face the internet without the gateway | Decided 2026-12-26 with mcp-gateway: its `docs/decisions/mcp-repo-boundaries.md` @ `68a4306`, items 3 and 4 |

Nothing here needs a Google Cloud app. Any login service is chosen in mcp-gateway now.

## Not checked

- Rechecked at the source by the lead on 2026-12-14: the working group list, Porkbun's first file, and Google's metadata. The other rows were read once.
- Codex, Cursor, Grok and opencode were not run against our server. Their rows come from docs and the working group.
- Which fields besides the login ones ChatGPT fills in by itself. The name in the screenshot may have been typed.
- None of the three login services was tried.
