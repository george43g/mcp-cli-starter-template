# Skills index

Every repo skill's source lives in `skills/<name>/`. `.agents/skills/<name>`
(Codex, opencode and Cursor) and `.claude/skills/<name>` (Claude Code) are
tracked relative symlinks to it. After adding a skill, run
`link-repo-skills --install <name>` and commit all three paths;
`pnpm check:skills` fails on a missing or wrong link.

This repo's own skill: [`skills/example-cli/SKILL.md`](skills/example-cli/SKILL.md).
<!-- if:both -->
And its Rust twin's: [`skills/example-cli-rs/SKILL.md`](skills/example-cli-rs/SKILL.md).
<!-- endif:both -->

Guidance shared by every repo built from this template is not copied here. Each
piece installs on its own:

- `cli-artifacts` keeps CLI help docs, completions and manpages in step.
- `workspace-scaffolding` helps choose an official generator for a new
  workspace package.

```bash
npx skills add george43g/mcp-cli-starter-template --skill <name>
```
