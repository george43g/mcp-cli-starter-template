# Role skills: install links only

This directory holds relative links, never skill content (`repo-scoped-skills`).

- Source: `skills/<name>/SKILL.md` in this role directory.
- Install: `link-repo-skills --install <name> team/<role>` makes this link and
  its twin in `.claude/skills/`.
- A skill the whole fleet needs is not a role skill. It goes to fleet-stack.

Delete this file once the first link exists, or keep it if the directory
would otherwise be empty.
