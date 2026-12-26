---
name: example-cli-rs
description: Use when a task needs the example-cli-rs command. Names the cheapest command for each job, how to get JSON, and where the logs are.
metadata:
  owner: example-cli-rs
---

<!--
AI AGENT INSTRUCTIONS: this file is a scaffold. It describes the starter's demo
commands. Rewrite it for the real ones, then delete this comment.

There is no server, so this skill is the whole interface: a command it does not
name is one an agent will not find. Keep the table to one row per job, cheapest
command first. A test in src/generated_docs.rs fails when a command or flag shown
in a bash block here does not exist.
-->

# example-cli-rs

Run the command and read its text. Add `--human` in every call that you read
yourself: it is the default here, and it works the same way in every tool built
from this starter. Use `--json` only when a program reads the output; the same
list costs several times as many tokens that way.

## The cheapest command for each job

| Job | Command |
|---|---|
| See what is in a folder | `example-cli-rs list <dir> --human` |
| Only the first few entries | `example-cli-rs list <dir> --limit 10 --human` |
| Paths, dates or exact sizes | `example-cli-rs list <dir> --json`, piped to `jq` |
| Check the tool can run here | `example-cli-rs doctor --human` |
| Check that a call works at all | `example-cli-rs noop --input hi --human` |

```bash
example-cli-rs list . --limit 10 --human
example-cli-rs list . --json | jq -r '.entries[].path'
example-cli-rs noop --input "hello" --upper --human
example-cli-rs doctor --human
```

## Good to know

- `list` stops at 50 entries and says how many it left out. `--limit 0` shows all.
- Exit code 0 means it worked. 1 means it failed, and the reason is on stderr.
- Logs are NDJSON files. `example-cli-rs doctor` prints the folder; add `--verbose`
  to also see warnings and errors on stderr.
