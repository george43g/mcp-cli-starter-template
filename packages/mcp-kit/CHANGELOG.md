# [@george43g/mcp-kit-v3.4.0](https://github.com/george43g/mcp-cli-starter-template/compare/mcp-kit-v3.3.0...mcp-kit-v3.4.0) (2026-12-16)


### Features

* **mcp-kit:** send server and resource identity to clients ([#158](https://github.com/george43g/mcp-cli-starter-template/issues/158)) ([8205f0a](https://github.com/george43g/mcp-cli-starter-template/commit/8205f0aa819333c9ca89a14546298a74814ffc3f))

# [@george43g/mcp-kit-v3.3.0](https://github.com/george43g/mcp-cli-starter-template/compare/mcp-kit-v3.2.0...mcp-kit-v3.3.0) (2026-12-14)


### Features

* **mcp-kit:** serve skills and both MCP protocol versions from a createServer factory ([#153](https://github.com/george43g/mcp-cli-starter-template/issues/153)) ([9e237fb](https://github.com/george43g/mcp-cli-starter-template/commit/9e237fb8c70df7b37c21cf9bd8ffa887ba8aaef5))

# [@george43g/mcp-kit-v3.2.0](https://github.com/george43g/mcp-cli-starter-template/compare/mcp-kit-v3.1.0...mcp-kit-v3.2.0) (2026-12-06)


### Features

* **mcp-kit:** derive a tool's text block from its result with toText ([#144](https://github.com/george43g/mcp-cli-starter-template/issues/144)) ([9efe6ba](https://github.com/george43g/mcp-cli-starter-template/commit/9efe6ba923445e9b7b5ea602ad64f6b820d2c0d0))

# [@george43g/mcp-kit-v3.1.0](https://github.com/george43g/mcp-cli-starter-template/compare/mcp-kit-v3.0.0...mcp-kit-v3.1.0) (2026-10-15)


### Features

* **mcp-kit:** add a filter deny reason and opt-in strictArgs ([#141](https://github.com/george43g/mcp-cli-starter-template/issues/141)) ([20c35ee](https://github.com/george43g/mcp-cli-starter-template/commit/20c35ee36117040648d50e5ec53ffee6a3c6c534)), closes [#28](https://github.com/george43g/mcp-cli-starter-template/issues/28)

# [@george43g/mcp-kit-v3.0.0](https://github.com/george43g/mcp-cli-starter-template/compare/mcp-kit-v2.0.0...mcp-kit-v3.0.0) (2026-10-15)


* feat(mcp-kit)!: emit JSON Schema 2020-12 from zod 4, add tool filter and /testing ([#140](https://github.com/george43g/mcp-cli-starter-template/issues/140)) ([4efde48](https://github.com/george43g/mcp-cli-starter-template/commit/4efde48d4b5bdb6029e3f73639d8130d8fa61c9e))


### BREAKING CHANGES

* mcp-kit 3.0.0 requires zod 4 as a peer and emits JSON Schema 2020-12 without $schema; see packages/mcp-kit/README.md "Migrating from 2.x to 3.0.0".

# [@george43g/mcp-kit-v2.0.0](https://github.com/george43g/mcp-cli-starter-template/compare/mcp-kit-v1.0.0...mcp-kit-v2.0.0) (2026-08-30)


* feat(mcp-kit)!: robustness becomes a peerDependency, removing the split-instance failure ([#109](https://github.com/george43g/mcp-cli-starter-template/issues/109)) ([02ef4dc](https://github.com/george43g/mcp-cli-starter-template/commit/02ef4dce0ad8719fe2b31f8f321b9aed9c41bc7a)), closes [george43g/golden-mcp#test](https://github.com/george43g/golden-mcp/issues/test)


### BREAKING CHANGES

* @george43g/robustness moved from dependencies to
peerDependencies. Consumers that relied on mcp-kit to install it transitively
must now declare it themselves; any 0.x range satisfies the peer.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017ecZmiZMQZDJcjvSxNozKH

* fix(scaffolder): make `test` depend on its own build, not just upstream's

The log-prefix test added in this PR exercises the BUILT bin, and the E2E smoke
proved the task graph does not guarantee one exists:

# [@george43g/mcp-kit-v1.0.0](https://github.com/george43g/mcp-cli-starter-template/compare/mcp-kit-v0.1.0...mcp-kit-v1.0.0) (2026-08-28)


* feat(mcp-kit)!: throw when a devOnly tool has no devOnlyEnabled predicate — cuts 1.0.0 ([#106](https://github.com/george43g/mcp-cli-starter-template/issues/106)) ([9c51a62](https://github.com/george43g/mcp-cli-starter-template/commit/9c51a623b2c8fe233d53b572d804b90c6280d5c4)), closes [#47](https://github.com/george43g/mcp-cli-starter-template/issues/47)


### BREAKING CHANGES

* buildDispatcher throws at construction if the registry contains
a devOnly tool and no devOnlyEnabled predicate is supplied. Pass the predicate,
or drop devOnly from those tool definitions.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017ecZmiZMQZDJcjvSxNozKH
