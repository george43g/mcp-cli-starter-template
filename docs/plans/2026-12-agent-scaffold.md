# Agent scaffold: `mcp-scaffold init --kind repo-agent | role-agent`

## Status

`active` (2026-12-17). Both PRs merged: #160 (`e056edb`, repo-agent) and #161 (`aa60070`, role-agent), on George's yes from his board. Waiting on step 3: the executive switches onboarding-agent over and deletes its template.

- 2026-12-16: George, to the executive: *"is that truly very different from the starter template that was offered by mcp-starter-template? ... there's a lot of prior art and work that was put into the mcp-starter-template - that should simply be extended so that it can produce a role/agent repo with the correct flags/params set."*
- 2026-12-16 16:42, George's board answer as relayed by the executive: also write a one-file profile into each tool's own agents folder (`.claude/agents/<name>.md`, `.opencode/agents/<name>.md`, `.github/agents/<name>.agent.md`) that points at the agent's home.

## Goal

Make new fleet agents with the scaffolder instead of by hand, so every agent home has the same checked harness.

- `init --kind repo-agent --name <n>`: a new repo with the agent harness and no MCP, CLI or TUI code. `add-mcp-app` adds a tool later.
- `init --kind role-agent --name <role> --repo <path>`: `<repo>/team/<role>/` inside an existing repo. No new git, and the attribute line goes in the repo root's `.gitattributes`.

**Accepted when:**
1. A fresh repo-agent passes `check:docs`, `check:skills` and `link-repo-skills --check`. `evaluate:retrofit` on `~/repos/fleet-ide` lists only real gaps.
2. Regenerating `~/repos/executive/team/codexbar-plugins` differs from the executive's copy only where the executive wants it to.
3. onboarding-agent calls the scaffolder, and the executive deletes its template.

## Decisions

| Question | Answer | Why |
|---|---|---|
| Flag | `init --kind repo-agent\|role-agent`; the default kind is today's tool | Executive's pick (a) |
| Role items | The root ledger, as now. The scaffold writes only the note | Executive's pick (b); `itemlog` writes at the git toplevel |
| MCP servers in a new agent | None | Executive's pick (c), as its template |
| Phases | repo-agent runs 01, 02 and 11, plus a new `11/m2-agent-identity`. It skips 03, 07, 08, 09, 10 and 12 | Those are the tool's code, build and release |
| Role text | The executive's template, moved into `lib/` word for word | One source; the executive deletes its copy |
| Launch file | Printed or written to a path given; never into dotfiles | dotfiles is another repo; its owner merges it |
| Name check | onboarding-agent keeps it and passes a checked name | `docs/fleet/naming.md` belongs to fleet-stack |
| `--with mcp\|cli\|tui` | Not added; `add-mcp-app` already does it | No second path to the same output |
| Tool profiles | A repo agent's go in its own repo. A role's go in its repo's root folders (`<repo>/.claude/agents/<role>.md` and so on) and point into `team/<role>/`. Never in `~/` | George's card, 16:42, via the executive: profiles exist "so each tool's own subagent menu finds it", and a menu lists the repo it is opened in. Settled 2026-12-16 |

## Discoveries

- Phase 11 (`apps/scaffolder/src/phases/11-agent-files/m1-agent-files.ts`) already writes AGENTS.md, the CLAUDE.md link, `.mcp.json`, `.codex`, `.cursor` and skill links, and a minimal AGENTS.md for a generic existing repo.
- The executive's template is `~/repos/executive/skills/onboarding-agent/template/`, 11 files.

## Steps

1. **PR 1, repo-agent.** `--kind` plumbing, phase skipping, `11/m2-agent-identity` (`.claude/settings.json` with `BUS_AGENT`, `ITEMLOG_AGENT` and `autoMemoryDirectory`; `memory/`; `docs/HANDOFF.md` for a reader with no history; the ledger and `merge=itemlog` through itemlog's own commands; the tool profiles), a tracked golden `example-agent/` with the drift test, and the fleet-ide comparison.
2. **PR 2, role-agent.** Target `<repo>/team/<role>/`, root `.gitattributes`, the executive's text, and the codexbar-plugins comparison.
3. Tell the executive to switch onboarding-agent over.

## Validation

PR 1 (`feat/agent-scaffold`, Grok's `39cd5f5` plus the lead's review fix):
- Scaffolder tests 243/243; `CI=1 pnpm verify` exit 0 (Grok's run, then rerun below). The tool's `example/` is byte for byte unchanged.
- `apply --kind repo-agent --name fleet-ide --execute` on a copy of `~/repos/fleet-ide` (2026-12-16): it kept the hand-written `AGENTS.md` and `docs/HANDOFF.md` and added only what fleet-ide lacks: `.claude/settings.json` (names and memory), `memory/`, the three profiles and an empty `.mcp.json`. A second run changed nothing. The copy was deleted and the real fleet-ide left untouched.
PR 2 (`feat/agent-scaffold-role`, Grok's `4cf20fc` on PR 1):
- Scaffolder tests 247/247; `CI=1 pnpm verify` exit 0 (Grok's run and the lead's).
- `init --kind role-agent --name probe-role` on a copy of `~/repos/executive`, twice: the second run changed nothing. Root profiles point into `team/probe-role/`. The copy was deleted.
- Regenerating codexbar-plugins (as `codexbar-plugins-new`) against the executive's hand-made role: every difference is intended. The living role carries its real purpose, rules and date; the new one carries the template's placeholders and the new name (`.fleet-local/shadow/agent-scaffold-role/codexbar.diff`, not tracked).
- Role text lives in `11-agent-files/role-lib/`, not the phase's `lib/`, which is the tool's golden surface.

Landing, 2026-12-17:
- CI on #160 caught that the ledger merge line came from `itemlog install-hook`, so `example-agent/` differed on a machine without itemlog. The scaffold now writes that line itself.
- CI on #161 (Windows) caught that `path.relative` gave backslashes in `autoMemoryDirectory`. Fixed with forward slashes.
- After the merge, `mcp-scaffold` from this checkout's build (the global command points there) made a repo agent end to end.

- A second run reports "1 applied" when it preserves divergent files. That is the scaffolder's existing convention (`m1-agent-files.ts` does the same), not new.

## Recovery

Each PR stands alone and publishes nothing. The scaffolder is not on npm. Revert the PR to undo it.
