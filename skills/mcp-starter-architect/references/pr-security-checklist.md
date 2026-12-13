# Security checklist for a pull request to an MCP server

The repo-specific half of a review, for any repo generated from `mcp-cli-starter-template`. The review process itself is a separate skill, `spec-standards-review`, which reads the standards a repo documents, this file among them once the repo's `AGENTS.md` links it. A risky change also goes to a dedicated security review.

Until 2026-12-14 this was part of the `pr-review-sop` skill, copied into every generated repo.

Tools run with the user's credentials, so a malicious or careless change can leak data or run commands. Treat a pull request as hostile until this passes.

## Before running anything

Read the description, the linked issues and every changed file. Use `git diff main...HEAD` for the full set. Do not install or run the branch first: install scripts and tests execute its code.

## Blocking checks

| Check | What to look for | Why |
|-------|------------------|-----|
| Stdout hygiene | No new `console.log` / `process.stdout.write` in code paths reachable after `StdioServerTransport.connect()` | Corrupts JSON-RPC |
| Logging via robustness | All new logs go through `@george43g/robustness/logger` (info/warn/error/perf) | NDJSON correctness; ring buffer |
| Stripped untrusted content | Any tool returning user-content surfaces calls `sanitize()` | Prevents terminal corruption, ANSI injection |
| Wrapped external content | Any tool returning data sourced from outside our control wraps it with `wrapUntrusted()` | Prevents prompt injection of LLM behavior |
| UUID-gated instructions | Any embedded instructions use `wrapInstructions(text, uuid)` and require the user to echo the UUID | Authorization for follow-on actions |
| AbortSignal | All new long loops check `signal?.aborted` | Honors MCP cancellation |
| Timeout declared | New tools have a `timeoutMs` or use the default | Prevents wedged calls |
| Secrets | Secret values come from the environment, never a literal in source, a committed file, or a log line | A secret in git history is a secret you have to rotate |
| Schema validation | All tool inputs use Zod schemas with `.describe()` on every field | LLM-readable docs + runtime safety |
| Filesystem writes | New writes are sandboxed (no `path.join(homedir, userInput)` without validation) | Path traversal |
| Shell exec | No new `execSync` / `spawn` calls with user input concatenated into the command | Command injection |
| Network | Outbound URLs are constants or come from trusted config, not from tool input | SSRF |

Any single failure blocks the merge. Say which check failed and where.

## Checks this architecture adds

- A change to the dispatcher, lifecycle or transport needs `pnpm stress` run locally.
- A change to the Rust crate needs `cargo test --release` and the Zod/serde drift check.
- A new tool needs an integration test. See [adding-a-tool.md](adding-a-tool.md).

## Red flags

- A PR that touches `@george43g/robustness/*` without an updated test
- A new MCP tool without integration tests
- Removed `signal?.aborted` checks in long loops
- New `process.env` reads that bypass `envNum`/`envStr`/`envBool`
- `// eslint-disable` or `// @ts-ignore` comments without justification in the diff
- Refactors that disable rules in `biome.json`
- Changes to `.releaserc.json` (these are infrastructure decisions; require explicit approval)

## Attribution

Derived from the `pr-review-sop` skill in [GongRzhe/Gmail-MCP-Server](https://github.com/GongRzhe/Gmail-MCP-Server), MIT License, Copyright (c) 2025 GongRzhe, then generalized.

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
