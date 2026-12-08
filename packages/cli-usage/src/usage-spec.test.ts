import { Command, Option } from "commander";
import { describe, expect, it } from "vitest";
import { describeOption, emitUsageSpec, kdlString } from "./index.js";

const OPTS = { banner: "// b", longAbout: "long", afterLongHelp: "# S\n\ntext" };

/** A miniature program with every shape logs and shot use, plus a nested command. */
function sample(): Command {
  const p = new Command();
  p.name("demo")
    .description("a demo")
    .version("1.2.3")
    .option("--base-url <url>", "base")
    .addOption(new Option("--format <fmt>", "output format").choices(["png", "jpg"]));
  p.command("query <phrase>")
    .description("search")
    .option("-s, --since <duration>", "how far back", "24h")
    .option("--json", "emit JSON");
  p.command("tail [app]").description("follow");
  p.command("doctor").description("prove it works");
  p.command("config").description("settings").command("set <key> <values...>").description("set");
  return p;
}

/**
 * The whole contract in one place. Every targeted test below explains one line
 * of this; this one catches the change none of them thought to look for.
 */
const EXPECTED = `// b

name "demo"
bin "demo"
about "a demo"
long_about "long"

flag "--base-url" help="base" {
    arg "<url>"
}
flag "--format" help="output format" {
    arg "<fmt>" {
        choices "png" "jpg"
    }
}

cmd "query" help="search" {
    arg "<phrase>"
    flag "-s --since" help="how far back (default: 24h)" {
        arg "<duration>"
    }
    flag "--json" help="emit JSON"
}

cmd "tail" help="follow" {
    arg "[app]" required=#false
}

cmd "doctor" help="prove it works"

cmd "config" help="settings" {
    cmd "set" help="set" {
        arg "<key>"
        arg "<values...>"
    }
}

after_long_help "# S\\n\\ntext"
`;

describe("kdlString", () => {
  it("escapes quotes, backslashes and newlines so the spec stays one line per node", () => {
    expect(kdlString('a "b" \\ c\nd')).toBe('"a \\"b\\" \\\\ c\\nd"');
  });

  it("escapes a tab rather than emitting it raw", () => {
    expect(kdlString("a\tb")).toBe('"a\\tb"');
  });
});

describe("describeOption", () => {
  it("splits a commander flag string into long, short and value name", () => {
    const o = sample().commands[0]!.options.find((x) => x.long === "--since")!;
    expect(describeOption(o)).toMatchObject({
      long: "--since",
      short: "-s",
      valueName: "duration",
      defaultValue: "24h",
      choices: undefined,
    });
  });

  it("reports no value name for a boolean flag", () => {
    const o = sample().commands[0]!.options.find((x) => x.long === "--json")!;
    expect(describeOption(o).valueName).toBeUndefined();
  });

  it("carries commander's .choices()", () => {
    const o = sample().options.find((x) => x.long === "--format")!;
    expect(describeOption(o).choices).toEqual(["png", "jpg"]);
  });
});

describe("emitUsageSpec", () => {
  const spec = emitUsageSpec(sample(), OPTS);

  it("emits exactly the expected spec for the sample program", () => {
    expect(spec).toBe(EXPECTED);
  });

  it("emits the program identity usage(1) requires", () => {
    expect(spec).toContain('name "demo"');
    expect(spec).toContain('bin "demo"');
    expect(spec).toContain('about "a demo"');
    expect(spec).toContain('long_about "long"');
  });

  it("starts with the banner, so a reader knows not to edit the file", () => {
    expect(spec.startsWith("// b\n\n")).toBe(true);
  });

  it("writes a short flag inside the flag string, not as a `short=` key", () => {
    // Measured 2026-09-08 against usage 3.3.0: `short=` and `alias=` are rejected
    // outright, and `-s,--since` errors with "short flags must be a single
    // character". `-s --since` is the only accepted form, so this asserts the
    // shape rather than merely that a short flag appears somewhere.
    expect(spec).toContain('flag "-s --since"');
    expect(spec).not.toContain("short=");
  });

  it("declares a value-taking flag with a child arg and a bare flag without one", () => {
    expect(spec).toMatch(/flag "-s --since"[^\n]*\{\n\s+arg "<duration>"\n\s+\}/);
    expect(spec).toMatch(/flag "--json" help="emit JSON"\n/);
  });

  it("carries the default value into the help text, where a reader sees it", () => {
    expect(spec).toContain("(default: 24h)");
  });

  it("marks an optional argument required=#false and a required one not", () => {
    expect(spec).toContain('arg "<phrase>"\n');
    expect(spec).toContain('arg "[app]" required=#false');
  });

  it("writes a variadic argument with a trailing ...", () => {
    expect(spec).toContain('arg "<values...>"');
  });

  it("omits commander's own --help and --version, which usage renders itself", () => {
    expect(spec).not.toContain('flag "--help"');
    expect(spec).not.toContain("--version");
    expect(spec).not.toContain('"-V');
  });

  it("does not invent a version node from commander's .version()", () => {
    // Recording what the emitter does, not endorsing it: both committed specs
    // were generated without one, and adding it would change every man page.
    expect(spec).not.toMatch(/^version /m);
    expect(spec).not.toContain("1.2.3");
  });

  it("emits a command with no options or args as a single line, not an empty block", () => {
    expect(spec).toContain('cmd "doctor" help="prove it works"\n');
    expect(spec).not.toMatch(/cmd "doctor"[^\n]*\{\s*\}/);
  });

  it("emits a nested subcommand inside its parent rather than dropping it", () => {
    expect(spec).toMatch(/cmd "config" help="settings" \{\n {4}cmd "set" help="set" \{\n/);
  });

  it("appends the man-page sections the generator would otherwise drop", () => {
    expect(spec).toMatch(/\nafter_long_help "# S\\n\\ntext"\n$/);
  });

  it("is a pure function — same program in, same bytes out", () => {
    expect(emitUsageSpec(sample(), OPTS)).toBe(spec);
  });
});

describe("choices", () => {
  it("emits commander's .choices() as a usage `choices` node, so completions offer them", () => {
    const p = new Command();
    p.name("demo").addOption(new Option("--format <fmt>", "output format").choices(["png", "jpg"]));
    const spec = emitUsageSpec(p, OPTS);
    expect(spec).toMatch(/arg "<fmt>" \{\n\s+choices "png" "jpg"\n\s+\}/);
  });

  it("nests the choices node inside a subcommand's flag at the subcommand's indent", () => {
    const p = new Command();
    p.name("demo")
      .command("render")
      .addOption(new Option("--level <l>", "how loud").choices(["low", "high"]));
    expect(emitUsageSpec(p, OPTS)).toContain(
      [
        'cmd "render" {',
        '    flag "--level" help="how loud" {',
        '        arg "<l>" {',
        '            choices "low" "high"',
        "        }",
        "    }",
        "}",
      ].join("\n"),
    );
  });

  it("emits no choices node for a free-form value", () => {
    const p = new Command();
    p.name("demo").option("--out <path>", "where");
    expect(emitUsageSpec(p, OPTS)).not.toContain("choices");
  });
});
