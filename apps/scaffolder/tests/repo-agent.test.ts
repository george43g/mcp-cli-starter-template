import { existsSync, readdirSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/core/program.js";

const cleanup: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const cwd of cleanup.splice(0)) await rm(cwd, { recursive: true, force: true });
});

async function homeDir(): Promise<string> {
  const cwd = await mkdtemp(join(homedir(), ".agent-scaffold-test-"));
  cleanup.push(cwd);
  return cwd;
}

function tree(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (rel: string) => {
    for (const name of readdirSync(join(dir, rel))) {
      if (name === ".git") continue;
      const next = rel ? `${rel}/${name}` : name;
      const abs = join(dir, next);
      if (statSync(abs).isDirectory()) walk(next);
      else out.set(next, readFileSync(abs, "utf8"));
    }
  };
  walk("");
  return out;
}

describe("init --kind", () => {
  it("tool is unchanged when the flag is omitted or set to tool", async () => {
    const plain = await mkdtemp(join(tmpdir(), "scaffolder-kind-plain-"));
    const flagged = await mkdtemp(join(tmpdir(), "scaffolder-kind-tool-"));
    cleanup.push(plain, flagged);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await buildProgram().parseAsync(
      ["--no-banner", "init", plain, "--name", "fresh-tool", "--no-install"],
      { from: "user" },
    );
    await buildProgram().parseAsync(
      ["--no-banner", "init", flagged, "--name", "fresh-tool", "--kind", "tool", "--no-install"],
      { from: "user" },
    );
    expect(tree(flagged)).toEqual(tree(plain));
    expect(existsSync(join(plain, "package.json"))).toBe(true);
    expect(existsSync(join(plain, ".claude/agents/fresh-tool.md"))).toBe(false);
  }, 30_000);

  it("repo-agent writes the home and no Node package", async () => {
    const cwd = await homeDir();
    const lines: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    await buildProgram().parseAsync(
      ["--no-banner", "init", cwd, "--name", "demo-agent", "--kind", "repo-agent", "--no-install"],
      { from: "user" },
    );

    expect(existsSync(join(cwd, "package.json"))).toBe(false);
    expect(existsSync(join(cwd, "pnpm-workspace.yaml"))).toBe(false);
    expect(existsSync(join(cwd, "mise.toml"))).toBe(false);
    expect(existsSync(join(cwd, ".nvmrc"))).toBe(false);
    expect(existsSync(join(cwd, "apps"))).toBe(false);

    const agents = await readFile(join(cwd, "AGENTS.md"), "utf8");
    expect(agents).toContain("demo-agent: agent instructions");
    expect(agents).toContain("docs/HANDOFF.md");
    expect(readlinkSync(join(cwd, "CLAUDE.md"))).toBe("AGENTS.md");
    expect(readFileSync(join(cwd, "CLAUDE.md"), "utf8")).toContain("Read first");
    const settings = JSON.parse(await readFile(join(cwd, ".claude/settings.json"), "utf8"));
    expect(settings.env.BUS_AGENT).toBe("demo-agent");
    expect(settings.env.ITEMLOG_AGENT).toBe("demo-agent");
    expect(settings.autoMemoryDirectory.startsWith("~/")).toBe(true);
    expect(settings.autoMemoryDirectory.endsWith("/memory")).toBe(true);
    expect(settings.autoMemoryDirectory.startsWith("/")).toBe(false);
    expect(existsSync(join(cwd, "memory/.gitkeep"))).toBe(true);
    const handoff = await readFile(join(cwd, "docs/HANDOFF.md"), "utf8");
    expect(handoff).toContain("demo-agent handoff");
    expect(handoff).toContain("itemlog summary");
    const mcp = JSON.parse(await readFile(join(cwd, ".mcp.json"), "utf8"));
    expect(mcp.mcpServers).toEqual({});
    // A profile's description is what a tool's agent menu shows.
    for (const profile of [
      ".claude/agents/demo-agent.md",
      ".opencode/agents/demo-agent.md",
      ".github/agents/demo-agent.agent.md",
    ]) {
      expect(await readFile(join(cwd, profile), "utf8")).toContain(
        "description: The demo-agent agent. Its home is this repository; read its AGENTS.md first.",
      );
    }
    const attributes = await readFile(join(cwd, ".gitattributes"), "utf8");
    expect(attributes).toContain("* text=auto eol=lf");
    expect(attributes).not.toContain("rust-accel");
    expect(await readFile(join(cwd, ".claude/agents/demo-agent.md"), "utf8")).toContain(
      "name: demo-agent",
    );
    expect(await readFile(join(cwd, ".opencode/agents/demo-agent.md"), "utf8")).toContain(
      "mode: primary",
    );
    expect(await readFile(join(cwd, ".github/agents/demo-agent.agent.md"), "utf8")).toContain(
      "Read AGENTS.md first.",
    );
    expect(lines.join("")).toContain("dotfiles/agent-launch/demo-agent.toml");

    const before = tree(cwd);
    await buildProgram().parseAsync(
      [
        "--no-banner",
        "apply",
        "--target",
        cwd,
        "--execute",
        "--name",
        "demo-agent",
        "--kind",
        "repo-agent",
        "--no-install",
      ],
      { from: "user" },
    );
    expect(tree(cwd)).toEqual(before);
  }, 30_000);

  it("refuses a repo-agent outside $HOME and writes nothing", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "scaffolder-outside-home-"));
    cleanup.push(cwd);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await expect(
      buildProgram().parseAsync(
        [
          "--no-banner",
          "init",
          cwd,
          "--name",
          "demo-agent",
          "--kind",
          "repo-agent",
          "--no-install",
        ],
        { from: "user" },
      ),
    ).rejects.toThrow(/outside \$HOME/);
    expect(readdirSync(cwd)).toEqual([]);
  });

  it("skips the ledger when itemlog is not on PATH", async () => {
    const cwd = await homeDir();
    const lines: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    const saved = process.env.PATH;
    process.env.PATH = "/usr/bin:/bin";
    try {
      await buildProgram().parseAsync(
        [
          "--no-banner",
          "init",
          cwd,
          "--name",
          "demo-agent",
          "--kind",
          "repo-agent",
          "--no-install",
        ],
        { from: "user" },
      );
    } finally {
      process.env.PATH = saved;
    }
    expect(lines.join("")).toContain("itemlog is not on PATH");
    expect(existsSync(join(cwd, "AGENTS.md"))).toBe(true);
    // The output must not depend on the machine: CI has no itemlog.
    expect(await readFile(join(cwd, ".gitattributes"), "utf8")).toContain(
      "docs/itemlog*.rec merge=itemlog",
    );
  });
});
