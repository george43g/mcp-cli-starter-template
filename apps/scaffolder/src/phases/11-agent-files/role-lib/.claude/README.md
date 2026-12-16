# Per-role Claude settings

`settings.json` here applies only to sessions started in this directory.
JSON has no comments, so the notes live in this file.

- Add only what this role needs beyond the user settings, and keep the two
  keys below. `check:harness` fails without the first.
- **`autoMemoryDirectory`:** this role's own `memory/`. Claude Code gives
  every directory of one repository the same auto-memory, so without the key
  the role loads the executive's memory as its own. The key takes only an
  absolute or `~/` path, so it names `~/repos/executive`.
- **`env`:** `BUS_AGENT` and `ITEMLOG_AGENT`, both the role name. Without
  `BUS_AGENT` a post from a role home is footed `executive@<host>` (`bus`
  1.3.0, measured 2026-12-09).
- **Permissions:** `allow` and `deny` rules for this role alone, such as a
  `deny` on paths it must never write.
- **Hooks:** a role's own hooks, such as the secretary's `SessionStart` hook
  in `team/secretary/.claude/settings.json`. Refer to this directory as
  `$CLAUDE_PROJECT_DIR`, never an absolute path.
- Machine-only overrides go in `settings.local.json`. Only the user's global gitignore
  excludes it, so never commit it.
- Role skills are not set here. See `../.agents/skills/README.md`.
