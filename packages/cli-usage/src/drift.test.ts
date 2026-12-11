import { AssertionError } from "node:assert";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Command } from "commander";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appDirLabel } from "./drift.js";
import { emitUsageSpec, expectUsageSpecMatches, writeUsageSpec } from "./index.js";

const OPTS = { banner: "// b", longAbout: "long", afterLongHelp: "# S" };

function program(help = "restrict to one host"): Command {
  const p = new Command();
  p.name("demo").description("a demo");
  p.command("query").option("--host <name>", help);
  return p;
}

/** Run `fn` and return what it threw, failing the test if it threw nothing. */
function thrown(fn: () => void): AssertionError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AssertionError);
    return error as AssertionError;
  }
  throw new Error("expected a throw, got none");
}

let root: string;
let kdl: string;

beforeEach(() => {
  // A fake workspace, so the regenerate hint can be asserted exactly.
  root = mkdtempSync(join(tmpdir(), "cli-usage-"));
  writeFileSync(join(root, "pnpm-workspace.yaml"), "packages: []\n");
  mkdirSync(join(root, "apps", "demo"), { recursive: true });
  kdl = join(root, "apps", "demo", ".usage.kdl");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("writeUsageSpec", () => {
  it("writes exactly what emitUsageSpec returns and reports the absolute path", () => {
    expect(writeUsageSpec(program(), kdl, OPTS)).toBe(kdl);
    expect(readFileSync(kdl, "utf8")).toBe(emitUsageSpec(program(), OPTS));
  });

  it("accepts a file URL, which is what import.meta.url gives an app", () => {
    expect(writeUsageSpec(program(), pathToFileURL(kdl), OPTS)).toBe(kdl);
  });
});

describe("expectUsageSpecMatches", () => {
  it("passes when the committed spec is what the program emits", () => {
    writeUsageSpec(program(), kdl, OPTS);
    expect(() => expectUsageSpecMatches(program(), kdl, OPTS)).not.toThrow();
    expect(() => expectUsageSpecMatches(program(), pathToFileURL(kdl), OPTS)).not.toThrow();
  });

  it("fails when one flag's help changed without a re-emit — the gap check:usage cannot see", () => {
    writeUsageSpec(program(), kdl, OPTS);
    const error = thrown(() =>
      expectUsageSpecMatches(program("restrict to one host; both spellings"), kdl, OPTS),
    );
    expect(error.message).toContain("is not what commander emits");
    expect(error.message).toContain("`mise run artifacts` in apps/demo");
  });

  it("carries actual and expected, so the runner prints a line diff", () => {
    writeUsageSpec(program(), kdl, OPTS);
    const fresh = program("changed");
    const error = thrown(() => expectUsageSpecMatches(fresh, kdl, OPTS));
    expect(error.actual).toBe(readFileSync(kdl, "utf8"));
    expect(error.expected).toBe(emitUsageSpec(fresh, OPTS));
  });

  it("keeps its message to one line, leaving the diff to the runner", () => {
    writeUsageSpec(program(), kdl, OPTS);
    const error = thrown(() => expectUsageSpecMatches(program("changed"), kdl, OPTS));
    expect(error.message).not.toContain("\n");
  });

  it("fails on a changed banner or prose too, not only on flags", () => {
    writeUsageSpec(program(), kdl, OPTS);
    expect(() => expectUsageSpecMatches(program(), kdl, { ...OPTS, longAbout: "new" })).toThrow(
      AssertionError,
    );
  });

  it("fails with the regenerate hint, not ENOENT, when the spec was never generated", () => {
    const error = thrown(() => expectUsageSpecMatches(program(), kdl, OPTS));
    expect(error.message).toContain("does not exist");
    expect(error.message).toContain("`mise run artifacts` in apps/demo");
  });
});

describe("appDirLabel", () => {
  it("names the app relative to the workspace root", () => {
    expect(appDirLabel(kdl)).toBe(join("apps", "demo"));
  });

  it("names this package correctly inside the real repository", () => {
    expect(appDirLabel(new URL("../.usage.kdl", import.meta.url))).toBe(
      join("packages", "cli-usage"),
    );
  });

  it("falls back to the absolute directory when no workspace root is above it", () => {
    const loose = mkdtempSync(join(tmpdir(), "cli-usage-loose-"));
    try {
      expect(appDirLabel(join(loose, ".usage.kdl"))).toBe(loose);
    } finally {
      rmSync(loose, { recursive: true, force: true });
    }
  });
});
