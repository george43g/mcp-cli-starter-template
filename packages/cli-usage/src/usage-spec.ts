/**
 * Emit a `usage(1)` KDL spec FROM commander's own command definitions.
 *
 * WHY THIS EXISTS RATHER THAN A HAND-WRITTEN `.usage.kdl`. `cli-convention`
 * settles it for a framework CLI: commander's definitions already are the source
 * of truth and already render `--help`, so "a hand-written kdl beside them would
 * be a second source". Two sources drift, and the drift is silent — the man page
 * describes a flag the binary dropped, and the reader trusts the man page.
 *
 * So: this walks the live `Command` tree and produces the spec; the man page and
 * completions are generated from that spec; `check:usage` regenerates those and
 * byte-compares; and `expectUsageSpecMatches` (./drift.ts) compares the spec
 * itself with what commander emits today. Adding a flag to `cli.ts` and
 * forgetting the artifacts is a test failure rather than a documentation lie.
 *
 * The spec is a PURE FUNCTION of the program object so it can be unit-tested
 * without running the generator or touching the filesystem.
 *
 * PROVENANCE. This was `apps/logs/src/usage-spec.ts`, then copied into
 * `apps/shot/src/usage-spec.ts` with `choices` support added. Both copies were
 * deleted when it moved here (2026-09-21). The union was kept: shot's `choices`
 * node, and logs' behaviour everywhere else, which the two never disagreed on.
 * Two things were added while moving it, neither of which changes the output of
 * either app: arguments are read from commander's PUBLIC `registeredArguments`
 * (it has been in the typings since commander 12, so the `any` cast both copies
 * carried was unnecessary), and a nested subcommand is emitted inside its parent
 * rather than silently dropped.
 *
 * It lived in the life-stack repository as `packages/cli-usage` until
 * 2026-12-08, when it moved here unchanged so that it can be published.
 */

import type { Argument, Command, Option } from "commander";

/** KDL v2 string escaping. Newlines are escaped rather than emitting a raw block. */
export function kdlString(value: string): string {
  return `"${value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t")}"`;
}

/** One commander option, in the terms usage(1) wants. */
export interface OptionDescription {
  /** `--since`. */
  readonly long: string;
  /** `-s`, or undefined when the option has no short form. */
  readonly short: string | undefined;
  /** `duration` for `--since <duration>`; undefined for a boolean flag. */
  readonly valueName: string | undefined;
  readonly help: string;
  readonly defaultValue: string | undefined;
  /** commander's `.choices([...])`, or undefined when the value is free-form. */
  readonly choices: readonly string[] | undefined;
}

/**
 * Commander stores an option's flag string as e.g. `-s, --since <duration>`.
 * usage wants the long name, the short as an alias, and any value as a child arg.
 */
export function describeOption(option: Option): OptionDescription {
  const valueMatch = /[<[]([^\]>]+)[\]>]/.exec(option.flags);
  return {
    long: option.long ?? option.flags.trim().split(/[ ,]/)[0] ?? option.flags,
    short: option.short ?? undefined,
    valueName: valueMatch?.[1],
    help: option.description ?? "",
    defaultValue: option.defaultValue === undefined ? undefined : String(option.defaultValue),
    choices: option.argChoices?.length ? option.argChoices : undefined,
  };
}

function emitFlag(option: Option, indent: string): string[] {
  const d = describeOption(option);
  // `--help` and `--version` are commander's own; usage renders them itself and
  // emitting them duplicates the entry in every completion.
  if (d.long === "--help" || d.long === "--version") return [];
  // usage declares a short alias INSIDE the flag string, space-separated:
  // `flag "-s --since"`. Measured 2026-09-08 against usage 3.5.6 — `short=`,
  // `alias=` and `-s,--since` are all rejected, the last with a specific error.
  const name = d.short ? `${d.short} ${d.long}` : d.long;
  const parts = [`${indent}flag ${kdlString(name)}`];
  const help = d.defaultValue ? `${d.help} (default: ${d.defaultValue})` : d.help;
  if (help) parts.push(`help=${kdlString(help)}`);
  if (!d.valueName) return [parts.join(" ")];
  const arg = `${indent}    arg ${kdlString(`<${d.valueName}>`)}`;
  return [
    `${parts.join(" ")} {`,
    // A `choices` node under the arg is what makes completions offer `png` and
    // `jpg` after `--format`. Without it they offer nothing.
    ...(d.choices
      ? [
          `${arg} {`,
          `${indent}        choices ${d.choices.map(kdlString).join(" ")}`,
          `${indent}    }`,
        ]
      : [arg]),
    `${indent}}`,
  ];
}

function emitArg(a: Argument, indent: string): string {
  const name = a.variadic ? `${a.name()}...` : a.name();
  const token = a.required ? `<${name}>` : `[${name}]`;
  const bits = [`${indent}arg ${kdlString(token)}`];
  if (a.description) bits.push(`help=${kdlString(a.description)}`);
  if (!a.required) bits.push("required=#false");
  return bits.join(" ");
}

function emitCommand(cmd: Command, indent: string): string[] {
  const header = [`${indent}cmd ${kdlString(cmd.name())}`];
  if (cmd.description()) header.push(`help=${kdlString(cmd.description())}`);
  const inner = `${indent}    `;
  const body = [
    ...cmd.registeredArguments.map((a) => emitArg(a, inner)),
    ...cmd.options.flatMap((o) => emitFlag(o, inner)),
    ...cmd.commands.flatMap((c) => emitCommand(c, inner)),
  ];
  if (body.length === 0) return [header.join(" ")];
  return [`${header.join(" ")} {`, ...body, `${indent}}`];
}

/** The prose commander has nowhere to hold. Each app writes it once, in `src/spec.ts`. */
export interface UsageSpecOptions {
  /** Header comment, so a reader of the file knows not to edit it. */
  readonly banner: string;
  /** Prose for the man page's DESCRIPTION. */
  readonly longAbout: string;
  /** Markdown sections appended to the man page — see cli-convention. */
  readonly afterLongHelp: string;
}

/** Build the complete KDL spec for a commander program. */
export function emitUsageSpec(program: Command, opts: UsageSpecOptions): string {
  const lines: string[] = [opts.banner.trimEnd(), ""];
  lines.push(`name ${kdlString(program.name())}`);
  lines.push(`bin ${kdlString(program.name())}`);
  lines.push(`about ${kdlString(program.description())}`);
  lines.push(`long_about ${kdlString(opts.longAbout)}`);
  lines.push("");

  for (const option of program.options) {
    lines.push(...emitFlag(option, ""));
  }
  if (program.options.length > 0) lines.push("");

  for (const cmd of program.commands) {
    lines.push(...emitCommand(cmd, ""), "");
  }

  lines.push(`after_long_help ${kdlString(opts.afterLongHelp)}`);
  return `${lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd()}\n`;
}
