# @george43g/cli-usage

Emits a [usage(1)](https://usage.jdx.dev) spec (`.usage.kdl`) from a commander
program, and provides the test that fails when the committed spec is not what
commander emits today.

A commander CLI's command definitions are its source of truth: they already
render `--help`. This package emits the spec from them, and the man page and
shell completions are then generated from the spec. A hand-written `.usage.kdl`
beside the definitions would be a second source, and the two drift without any
check noticing.

```sh
pnpm add -D @george43g/cli-usage
```

`commander` ^14 is a peer dependency. Only the build step and the tests import
this package; the CLI itself does not, so it belongs in `devDependencies`.

## API

```ts
import {
  emitUsageSpec, // (program, opts) => string. Pure function; the whole spec.
  writeUsageSpec, // (program, kdlPath, opts) => absolute path written.
  expectUsageSpecMatches, // (program, kdlPath, opts) => void, or throws.
  describeOption, // (option) => { long, short, valueName, help, defaultValue, choices }
  kdlString, // (value) => a quoted, escaped KDL v2 string
  type UsageSpecOptions, // { banner, longAbout, afterLongHelp }
} from "@george43g/cli-usage";
```

`kdlPath` is a path or a `file:` URL, so an app can pass
`new URL("../.usage.kdl", import.meta.url)`.

`expectUsageSpecMatches` throws node's `AssertionError` instead of calling a
test runner's `expect`, so it depends on no test framework. The error still
carries `actual` and `expected`, and Vitest prints the line diff from them.

The message names the fix as `mise run artifacts` in the app's directory, which
it reports relative to the nearest `pnpm-workspace.yaml` above the spec. That
task name is a convention of the repositories this package was written for; if
yours regenerates its artifacts another way, read the hint as "re-emit the spec
and rebuild what is generated from it".

## Adopting it in a commander CLI

1. `src/spec.ts` exports `usageSpec: UsageSpecOptions`: the banner, the man
   page's DESCRIPTION, and its sections as markdown. Commander has nowhere to
   hold any of these.
2. `src/emit-usage.ts` calls
   `writeUsageSpec(program, new URL("../.usage.kdl", import.meta.url), usageSpec)`.
   The app's artifacts task runs it, then builds the man page and completions
   from the spec with `usage generate`.
3. A test calls
   `expectUsageSpecMatches(program, new URL("../.usage.kdl", import.meta.url), usageSpec)`.

## Why the test is needed beside a freshness check

A freshness check regenerates the man page and completions from `.usage.kdl`
and byte-compares them with the committed copies. It never compares
`.usage.kdl` with commander. A flag changed in `cli.ts` without a re-emit
leaves three stale artifacts that agree with each other, and the check passes.
`expectUsageSpecMatches` covers that case.

## What the emitter does and does not emit

It emits: name, bin, about, `long_about`, every option (with the short form
inside the flag string, a child `arg` for a value, a `choices` node for
`.choices()`, and the default appended to the help text), each subcommand's
arguments (optional ones marked `required=#false`, variadic ones ending in
`...`), subcommands nested to any depth, and `after_long_help`.

It does not emit:

- commander's own `--help` and `--version` flags. usage renders them itself,
  and emitting them duplicates the entry in every completion.
- a `version` node.
- command aliases, or `.choices()` on a positional argument.

An option hidden with `.hideHelp()` is emitted like any other: nothing marks it
`hide=#true`.

## Prior art, checked 2026-09-21

`@usage-spec/commander` is the only commander integration that
usage.jdx.dev/spec/integrations lists. It is a community package, not part of
jdx/usage. At 1.1.0 it had 19 downloads a week and 2 stars, and it lists
commander as a regular dependency. It has no `after_long_help`, which is the
field that carries a man page's sections, so it was not adopted.
`@fig/complete-commander` emits a Fig spec, not a usage spec.

## History

Written in the `life-stack` repository on 2026-09-21, where two CLIs each
carried a copy of the emitter and only one tested its spec against commander.
It moved to this repository, unchanged in behaviour, on 2026-12-08 so that it
can be published and shared.

## Checks

```sh
pnpm --filter @george43g/cli-usage test
pnpm --filter @george43g/cli-usage typecheck
```
