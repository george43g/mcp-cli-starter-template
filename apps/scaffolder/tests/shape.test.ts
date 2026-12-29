/** `init`'s two shapes: a CLI and its skill (the default), or that plus a server. */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/core/program.js";
import { forCliOnly, resolveShape } from "../src/core/shape.js";
import { TEMPLATES } from "../src/generated/templates.js";

const cleanup: string[] = [];

async function target(): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), "scaffolder-shape-test-"));
  cleanup.push(cwd);
  return cwd;
}

async function scaffold(...args: string[]): Promise<void> {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  await buildProgram().parseAsync(["--no-banner", ...args, "--no-install"], { from: "user" });
}

/** Every file but git's own, path to content; a symlink maps to its target. */
function tree(root: string, dir = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.name === ".git") continue;
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) for (const [k, v] of tree(root, rel)) out.set(k, v);
    else if (entry.isSymbolicLink())
      out.set(rel, `-> ${readlinkSync(join(root, rel)).replaceAll("\\", "/")}`);
    else out.set(rel, readFileSync(join(root, rel), "utf8"));
  }
  return out;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const cwd of cleanup.splice(0)) await rm(cwd, { recursive: true, force: true });
});

describe("init without --mcp", () => {
  it("writes a CLI and its skill, and nothing that speaks of a server or a TUI", async () => {
    const cwd = await target();
    await scaffold("init", cwd, "--name", "fresh-tool");
    const files = tree(cwd);

    expect(files.has("apps/fresh-tool/src/commands/list.ts")).toBe(true);
    expect(files.has("skills/fresh-tool/SKILL.md")).toBe(true);
    expect(files.get(".claude/skills/fresh-tool")).toBe("-> ../../skills/fresh-tool");
    // Claude's desktop app refuses a plugin with a top-level bin/ folder.
    expect(existsSync(join(cwd, "bin"))).toBe(false);

    const allowed = [
      // This template's name, and the command that adds a server later.
      /mcp-cli-starter-template/g,
      /mcp-scaffold add-mcp-app/g,
      /mcp-scaffold/g,
      // readme-check.yml's credit line.
      /Gmail-MCP-Server/g,
      // turbo.json's own "ui": "tui".
      /"ui": "tui"/g,
      // A comment in the shared vitest preset, byte-identical to this repo's copy.
      /tui-kit's components/g,
    ];
    const leftovers: string[] = [];
    for (const [path, content] of files) {
      const text = allowed.reduce((t, re) => t.replace(re, ""), `${path}\n${content}`);
      const hit = text.match(
        /.*(?:mcp|\btui\b|\bink\b|\bhono\b|stdout-purity|guardrail|stress).*/i,
      );
      if (hit) leftovers.push(`${path}: ${hit[0]}`);
      if (/example[-_]cli|EXAMPLE[-_]CLI|example-repo|__GITHUB_SLUG__/.test(text)) {
        leftovers.push(`${path}: an unsubstituted placeholder`);
      }
    }
    expect(leftovers).toEqual([]);
  });

  it("substitutes a name that contains the placeholder once", async () => {
    const cwd = await target();
    await scaffold("init", cwd, "--name", "my-example-cli");
    const pkg = JSON.parse(readFileSync(join(cwd, "apps/my-example-cli/package.json"), "utf8"));
    expect(pkg.bin).toEqual({ "my-example-cli": "./dist/cli.js" });
  });

  it("stays without a server when apply runs over it later", async () => {
    const cwd = await target();
    await scaffold("init", cwd, "--name", "fresh-tool");
    const before = tree(cwd);
    await scaffold("apply", "--target", cwd, "--execute");
    // apply writes RETROFIT.md into every existing repo.
    const added = [...tree(cwd).keys()].filter((path) => !before.has(path));
    expect(added).toEqual(["RETROFIT.md"]);
  });
});

describe("add-mcp-app in a repo with no server", () => {
  it("brings what the first server needs, and keeps the CLI's own files", async () => {
    const cwd = await target();
    await scaffold("init", cwd, "--name", "fresh-tool");
    const before = tree(cwd);
    await scaffold("add-mcp-app", "extra", "--target", cwd);
    const after = tree(cwd);

    const root = JSON.parse(after.get("package.json") as string);
    expect(root.scripts.stress).toBeDefined();
    expect(root.scripts.verify).toMatch(/^pnpm check:stdout-purity && pnpm lint/);
    expect(root.pnpm.overrides).toHaveProperty("fast-uri");
    expect(Object.keys(JSON.parse(after.get(".mcp.json") as string).mcpServers)).toEqual([
      "extra-dev",
    ]);
    // Both of its projects: a missing one leaves its tests unchecked by tsc.
    expect(after.get("tsconfig.json")).toContain("./packages/shared-types/tsconfig.test.json");
    // Every script the root names is in the repo.
    for (const [, path] of JSON.stringify(root.scripts).matchAll(/node (scripts\/[\w-]+\.mjs)/g)) {
      expect(after.has(path as string), path).toBe(true);
    }
    const changed = [...before].filter(([path, text]) => after.get(path) !== text);
    expect(changed.map(([path]) => path).sort()).toEqual([
      ".gitignore",
      "package.json",
      "tsconfig.json",
    ]);
  }, 30_000);
});

describe("--mcp, --tui and --lang", () => {
  it.each([
    [["--mcp", "hosted"], /http-auth-behind-gateway/],
    [["--mcp", "sometimes"], /Invalid --mcp/],
    [["--tui"], /--tui needs --mcp stdio/],
    [["--mcp", "none", "--tui"], /--tui needs --mcp stdio/],
    [["--kind", "repo-agent", "--mcp", "stdio"], /--kind tool/],
    [["--lang", "python"], /Invalid --lang/],
    [["--lang", "rust", "--mcp", "stdio"], /add-mcp-app/],
    [["--lang", "both", "--mcp", "stdio", "--tui"], /add-mcp-app/],
    [["--lang", "rust", "--tui"], /add-mcp-app/],
    [["--lang", "rust", "--kind", "repo-agent"], /--kind tool/],
    [["--lang", "both", "--kind", "role-agent"], /--kind tool/],
    [["--lang", "rust", "--name", "build"], /Cargo refuses/],
  ])("%j is refused before anything is written", async (flags, message) => {
    const cwd = await target();
    await expect(scaffold("init", cwd, "--name", "fresh-tool", ...flags)).rejects.toThrow(message);
    expect(readdirSync(cwd)).toEqual([]);
  });

  it("--no-http and --no-tui say they do nothing, and only when a server is made", () => {
    expect(resolveShape({ http: false, tui: false }).notes).toEqual([]);
    const { notes } = resolveShape({ mcp: "stdio", http: false, tui: false });
    expect(notes.map((note) => note.split(" ")[0])).toEqual(["--no-tui", "--no-http"]);
    expect(resolveShape({ mcp: "stdio", tui: true, http: true }).notes).toEqual([]);
  });

  it("--no-tui is accepted, and stdio without --tui says the TUI stays", () => {
    expect(resolveShape({ tui: false })).toEqual({ mcp: "none", lang: "ts", notes: [] });
    expect(resolveShape({ mcp: "stdio" }).notes).toHaveLength(1);
    expect(resolveShape({ mcp: "stdio", tui: true })).toEqual({
      mcp: "stdio",
      lang: "ts",
      notes: [],
    });
  });
});

describe("forCliOnly", () => {
  it("throws when a phrase it rewords is gone from the template", () => {
    const vars = { name: "x", nameUpper: "X", scope: "@s" };
    const path = ".github/workflows/release.yml";
    const real = TEMPLATES[`12-ci-release/lib/${path}`] as string;
    expect(forCliOnly(path, real, vars)).not.toContain("Rust");
    expect(() => forCliOnly(path, real.replace("Setup Rust", "Rust"), vars)).toThrow(/no longer/);
  });
});

// A template line that fits only at some name lengths breaks the generated
// repo's own lint, which is the first step of its `verify`.
describe("generated code is formatted whatever the name's length", () => {
  const biome = createRequire(import.meta.url).resolve("@biomejs/biome/bin/biome");
  const names = ["a", "foo", "my-tool", "a-really-quite-long-tool-name"];
  const shapes = [
    ["--mcp", "none"],
    ["--mcp", "stdio", "--tui"],
    ["--lang", "rust"],
    ["--lang", "both"],
  ];
  it.each(names.flatMap((name) => shapes.map((shape) => ({ name, shape }))))(
    "$name $shape",
    { timeout: 30_000 },
    async ({ name, shape }) => {
      const cwd = await target();
      await scaffold("init", cwd, "--name", name, ...shape);
      const run = () =>
        execFileSync(process.execPath, [biome, "check", "."], { cwd, stdio: "pipe" });
      expect(run).not.toThrow();
    },
  );
});
