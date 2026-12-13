# Skills index

Every repo skill's source lives in `skills/<name>/`. `.agents/skills/<name>`
(Codex, opencode and Cursor) and `.claude/skills/<name>` (Claude Code) are
tracked relative symlinks to it. After adding a skill, run
`link-repo-skills --install <name>` and commit all three paths;
`pnpm check:skills` fails on a missing or wrong link.

This repo's own skill: [`skills/example-repo/SKILL.md`](skills/example-repo/SKILL.md).

Guidance shared by every repo built from this template is not copied here. It
lives in the template repo, and each piece installs on its own:

- [Adding an MCP tool](https://github.com/george43g/mcp-cli-starter-template/blob/main/skills/mcp-starter-architect/references/adding-a-tool.md) and the
  [pull-request security checklist](https://github.com/george43g/mcp-cli-starter-template/blob/main/skills/mcp-starter-architect/references/pr-security-checklist.md)
  are references of the `mcp-starter-architect` skill.
- `cli-artifacts` keeps CLI help docs, completions and manpages in step,
  including when the MCP app is removed.
- `workspace-scaffolding` helps choose an official generator for a new
  workspace package.

```bash
npx skills add george43g/mcp-cli-starter-template --skill <name>
```
