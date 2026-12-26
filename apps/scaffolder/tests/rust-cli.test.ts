/** `init --lang rust|both`: the CLI in Rust, alone or beside the TypeScript one. */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/core/program.js";
import { lockFor } from "../src/phases/08-cli-app/m3-rust-cli.js";

const cleanup: string[] = [];

async function target(): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), "scaffolder-rust-test-"));
  cleanup.push(cwd);
  return cwd;
}

async function scaffold(...args: string[]): Promise<void> {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  await buildProgram().parseAsync(["--no-banner", ...args, "--no-install"], { from: "user" });
}

async function init(name: string, lang: string): Promise<string> {
  const cwd = await target();
  await scaffold("init", cwd, "--name", name, "--lang", lang);
  return cwd;
}

/** Path to text of every file but git's own, `/` on every OS. */
function tree(root: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (entry.name === ".git") continue;
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(rel);
      else if (entry.isSymbolicLink()) out.set(rel, readlinkSync(join(root, rel)));
      else out.set(rel, readFileSync(join(root, rel), "utf8"));
    }
  };
  walk("");
  return out;
}

const read = (cwd: string, path: string) => readFileSync(join(cwd, path), "utf8");
const lockNames = (lock: string) =>
  [...lock.matchAll(/^\[\[package\]\]\nname = "(.+)"/gm)].map((match) => match[1] as string);

afterEach(async () => {
  vi.restoreAllMocks();
  for (const cwd of cleanup.splice(0)) await rm(cwd, { recursive: true, force: true });
});

describe("--lang rust", () => {
  it("writes one Rust tool, and no doc that speaks of TypeScript, npm or a server", async () => {
    const files = tree(await init("fresh-tool", "rust"));
    expect(files.get("apps/fresh-tool/Cargo.toml")).toContain('name = "fresh-tool"');
    expect(files.has("skills/fresh-tool/SKILL.md")).toBe(true);
    expect([...files.keys()].filter((path) => /\.(ts|tsx)$|tsconfig/.test(path))).toEqual([]);
    expect(readdirNames(files, "apps/")).toEqual(["fresh-tool"]);

    const leftovers: string[] = [];
    for (const [path, content] of files) {
      if (/example[-_]cli|EXAMPLE[-_]CLI|fresh[-_]tool[-_]rs/i.test(`${path}\n${content}`)) {
        leftovers.push(`${path}: a placeholder, or the name of the pair's Rust half`);
      }
      if (!/\.(md|mdx|mdc)$|docs\.json$|ci\.yml$/.test(path)) continue;
      const hit = content
        .replace(/mcp-cli-starter-template|mcp-scaffold( add-mcp-app)?/g, "")
        .match(
          /.*(?:typescript|vite|commander|\bzod\b|cli-kit|robustness|\.ts\b|\btsc\b|npm install -g|typecheck|semantic-release|RELEASE\.md|internals\/release|\bmcp\b).*/i,
        );
      if (hit) leftovers.push(`${path}: ${hit[0]}`);
    }
    expect(leftovers).toEqual([]);
  });
});

function readdirNames(files: Map<string, string>, prefix: string): string[] {
  const below = [...files.keys()].filter((path) => path.startsWith(prefix));
  return [...new Set(below.map((path) => path.slice(prefix.length).split("/")[0] as string))];
}

describe("--lang both", () => {
  it("writes the default TypeScript tool unchanged, and <name>-rs beside it", async () => {
    const both = tree(await init("fresh-tool", "both"));
    const plain = tree(await init("fresh-tool", "ts"));
    for (const [path, text] of plain) {
      if (/^(apps|skills|packages|scripts)\//.test(path)) expect(both.get(path), path).toBe(text);
    }
    expect(readdirNames(both, "apps/").sort()).toEqual(["fresh-tool", "fresh-tool-rs"]);
    expect(both.get("apps/fresh-tool-rs/Cargo.toml")).toContain('name = "fresh-tool-rs"');
    expect(both.get("apps/fresh-tool-rs/README.md")).toContain("FRESH_TOOL_RS_LOG_DIR");
    for (const tree of [".agents", ".claude"]) {
      expect(both.has(`${tree}/skills/fresh-tool`)).toBe(true);
      expect(both.has(`${tree}/skills/fresh-tool-rs`)).toBe(true);
    }
  });
});

describe.each(["rust", "both"])("later runs over a --lang %s repo", (lang) => {
  it("apply recognises it and adds nothing of its own", async () => {
    const cwd = await init("fresh-tool", lang);
    const before = tree(cwd);
    await scaffold("apply", "--target", cwd, "--execute");
    const after = tree(cwd);
    expect([...after.keys()].filter((path) => !before.has(path))).toEqual(["RETROFIT.md"]);
    expect([...before].filter(([path, text]) => after.get(path) !== text)).toEqual([]);
  });

  it("add-mcp-app brings what a TypeScript server needs", async () => {
    const cwd = await init("fresh-tool", lang);
    await scaffold("add-mcp-app", "extra", "--target", cwd);
    const root = JSON.parse(read(cwd, "package.json"));
    expect(root.scripts.verify).toContain("pnpm lint:rust");
    expect(root.scripts.verify.match(/pnpm typecheck/g)).toHaveLength(1);
    expect(root.scripts.verify.match(/pnpm check:test-projects/g)).toHaveLength(1);
    expect(root.devDependencies).toHaveProperty("typescript");
    expect(root.pnpm.overrides).toHaveProperty("postcss");
    const references = read(cwd, "tsconfig.json");
    expect(references).toContain('"./apps/extra"');
    expect(references).toContain('"./packages/shared-types/tsconfig.test.json"');
    for (const [, path] of JSON.stringify(root.scripts).matchAll(/node (scripts\/[\w-]+\.mjs)/g)) {
      expect(existsSync(join(cwd, path as string)), path).toBe(true);
    }
  }, 30_000);
});

it("a generated repo pins the Rust this repo is tested with", async () => {
  const pin = /^rust = .*$/m;
  const ours = read(resolve(import.meta.dirname, "../../.."), "mise.toml").match(pin)?.[0];
  expect(ours).toBeDefined();
  expect(read(await init("fresh-tool", "rust"), "mise.toml").match(pin)?.[0]).toBe(ours);
});

describe("whatever the name", () => {
  const names = ["a", "foo", "my-tool", "zz-top", "a-really-quite-long-tool-name", "foo-rs"];
  // Windows and a machine without Rust skip this; CI's Linux leg must not.
  const rustfmt = spawnSync("rustfmt", ["--version"]).status === 0;
  if (process.env.CI && process.platform === "linux" && !rustfmt) {
    throw new Error("rustfmt is missing, so nothing checks the format of generated Rust");
  }

  it.each(names.flatMap((name) => ["rust", "both"].map((lang) => ({ name, lang }))))(
    "$name --lang $lang: Cargo.lock is in cargo's order and the Rust is formatted",
    async ({ name, lang }) => {
      const cwd = await init(name, lang);
      const app = lang === "both" ? `${name}-rs` : name;
      const locked = lockNames(read(cwd, "Cargo.lock"));
      expect(locked).toContain(app);
      expect(locked).toEqual([...locked].sort());
      if (!rustfmt) return;
      const files = [...tree(cwd).keys()].filter((path) => path.endsWith(".rs"));
      // From here, not the new repo: mise refuses a mise.toml it was not told to trust.
      execFileSync(
        "rustfmt",
        ["--check", "--edition", "2021", ...files.map((path) => join(cwd, path))],
        { stdio: "pipe" },
      );
    },
  );
});

describe("lockFor", () => {
  const block = (name: string, version: string, ...uses: string[]) =>
    `[[package]]\nname = "${name}"\nversion = "${version}"\n` +
    (version === "0.0.0" ? "" : 'source = "registry"\n') +
    (uses.length > 0 ? `dependencies = [\n${uses.map((use) => ` "${use}",\n`).join("")}]\n` : "");
  const lock = (...blocks: string[]) => `version = 4\n\n${blocks.join("\n")}`;
  const a = block("a", "1.0.0", "log");
  const log = block("log", "0.4.2");

  it("moves the tool's entry and changes nothing else", () => {
    const tool = block("zed", "0.0.0", "a");
    expect(lockFor("zed", lock(a, tool, log))).toBe(lock(a, log, tool));
    expect(lockFor("zed", lock(a, log, tool))).toBe(lock(a, log, tool));
  });

  it("names the version of a dependency called the same as the tool", () => {
    const tool = block("log", "0.0.0", "a");
    expect(lockFor("log", lock(a, log, tool))).toBe(
      lock(block("a", "1.0.0", "log 0.4.2"), tool, log),
    );
  });
});
