import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/core/program.js";

const cleanup: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const cwd of cleanup.splice(0)) await rm(cwd, { recursive: true, force: true });
});

async function homeDir(prefix: string): Promise<string> {
  const cwd = await mkdtemp(join(homedir(), prefix));
  cleanup.push(cwd);
  return cwd;
}

function gitInit(cwd: string): void {
  const ran = spawnSync("git", ["init", cwd], { encoding: "utf8" });
  if (ran.status !== 0) throw new Error(ran.stderr || "git init failed");
}

function tree(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (rel: string) => {
    for (const name of readdirSync(join(dir, rel))) {
      if (name === ".git") continue;
      const next = rel ? `${rel}/${name}` : name;
      const abs = join(dir, next);
      if (statSync(abs).isSymbolicLink()) {
        out.set(next, `link:${readlinkSync(abs)}`);
        continue;
      }
      if (statSync(abs).isDirectory()) walk(next);
      else out.set(next, readFileSync(abs, "utf8"));
    }
  };
  walk("");
  return out;
}

async function initRole(repo: string, name: string, lines: string[]): Promise<void> {
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
  await buildProgram().parseAsync(
    ["--no-banner", "init", "--name", name, "--kind", "role-agent", "--repo", repo, "--no-install"],
    { from: "user" },
  );
}

describe("init --kind role-agent", () => {
  it("writes team/<role>/ and root profiles, and a second run changes nothing", async () => {
    const repo = await homeDir(".agent-scaffold-role-");
    gitInit(repo);
    const lines: string[] = [];
    await initRole(repo, "demo-role", lines);

    expect(existsSync(join(repo, "package.json"))).toBe(false);
    expect(existsSync(join(repo, "pnpm-workspace.yaml"))).toBe(false);
    expect(existsSync(join(repo, "mise.toml"))).toBe(false);
    expect(existsSync(join(repo, ".cursor"))).toBe(false);
    expect(existsSync(join(repo, ".codex"))).toBe(false);
    expect(existsSync(join(repo, "opencode.json"))).toBe(false);
    expect(existsSync(join(repo, "team/demo-role/.git"))).toBe(false);
    expect(existsSync(join(repo, "team/demo-role/.claude/agents"))).toBe(false);

    const agents = readFileSync(join(repo, "team/demo-role/AGENTS.md"), "utf8");
    expect(agents).toContain("# demo-role: role instructions");
    expect(agents).not.toContain("ORG-CHART.md");
    expect(agents).not.toContain("root router");
    expect(agents).toContain("docs/HANDOFF.md");
    expect(readlinkSync(join(repo, "team/demo-role/CLAUDE.md"))).toBe("AGENTS.md");

    const settings = JSON.parse(
      readFileSync(join(repo, "team/demo-role/.claude/settings.json"), "utf8"),
    );
    expect(settings.env.BUS_AGENT).toBe("demo-role");
    expect(settings.env.ITEMLOG_AGENT).toBe("demo-role");
    expect(settings.autoMemoryDirectory.startsWith("~/")).toBe(true);
    expect(settings.autoMemoryDirectory.endsWith("/team/demo-role/memory")).toBe(true);
    expect(settings.autoMemoryDirectory.startsWith("/")).toBe(false);

    const mcp = JSON.parse(readFileSync(join(repo, "team/demo-role/.mcp.json"), "utf8"));
    expect(mcp.mcpServers).toEqual({});
    const note = readFileSync(join(repo, "team/demo-role/docs/itemlog.rec.note.md"), "utf8");
    expect(note).toContain("the repository root's");
    expect(note).not.toContain("secretary");
    expect(note).not.toContain("Delete this note");
    expect(note).not.toContain("open question 2");
    const readme = readFileSync(join(repo, "team/demo-role/.claude/README.md"), "utf8");
    expect(readme).not.toContain("check:harness");
    expect(readme).toContain("this repository's memory");
    expect(readme).not.toContain("~/repos/executive");

    const profile = readFileSync(join(repo, ".claude/agents/demo-role.md"), "utf8");
    expect(profile).toContain("name: demo-role");
    expect(profile).toContain("team/demo-role/");
    expect(readFileSync(join(repo, ".opencode/agents/demo-role.md"), "utf8")).toContain(
      "mode: primary",
    );
    expect(readFileSync(join(repo, ".github/agents/demo-role.agent.md"), "utf8")).toContain(
      "Work in team/demo-role/.",
    );
    const attributes = readFileSync(join(repo, ".gitattributes"), "utf8");
    expect(attributes.match(/docs\/itemlog\*\.rec merge=itemlog/g)).toEqual([
      "docs/itemlog*.rec merge=itemlog",
    ]);
    const stdout = lines.join("");
    expect(stdout).toContain("dotfiles/agent-launch/demo-role.toml");
    expect(stdout).toContain('dir  = "');
    expect(stdout).toContain('/team/demo-role"');

    const before = tree(repo);
    await initRole(repo, "demo-role", []);
    expect(tree(repo)).toEqual(before);
  }, 30_000);

  it("keeps the org chart and check:harness lines when the repo has them", async () => {
    const repo = await homeDir(".agent-scaffold-role-keep-");
    gitInit(repo);
    mkdirSync(join(repo, "team"), { recursive: true });
    writeFileSync(join(repo, "AGENTS.md"), "# router\n");
    writeFileSync(join(repo, "team/ORG-CHART.md"), "# chart\n");
    writeFileSync(join(repo, "mise.toml"), '[tasks."check:harness"]\nrun = "true"\n');
    await initRole(repo, "kept-role", []);
    const agents = readFileSync(join(repo, "team/kept-role/AGENTS.md"), "utf8");
    expect(agents).toContain("The root router: `../../AGENTS.md`.");
    expect(agents).toContain("The org chart: `../ORG-CHART.md`.");
    const handoff = readFileSync(join(repo, "team/kept-role/docs/HANDOFF.md"), "utf8");
    expect(handoff).toContain("../../ORG-CHART.md");
    expect(readFileSync(join(repo, "team/kept-role/.claude/README.md"), "utf8")).toContain(
      "check:harness",
    );
  }, 30_000);

  it("preserves a profile and an itemlog attribute that already differ", async () => {
    const repo = await homeDir(".agent-scaffold-role-keepfile-");
    gitInit(repo);
    mkdirSync(join(repo, ".claude/agents"), { recursive: true });
    writeFileSync(join(repo, ".claude/agents/demo-role.md"), "custom menu text\n");
    writeFileSync(join(repo, ".gitattributes"), "*.md text\ndocs/itemlog*.rec merge=itemlog\n");
    await initRole(repo, "demo-role", []);
    expect(readFileSync(join(repo, ".claude/agents/demo-role.md"), "utf8")).toBe(
      "custom menu text\n",
    );
    const attributes = readFileSync(join(repo, ".gitattributes"), "utf8");
    expect(attributes).toBe("*.md text\ndocs/itemlog*.rec merge=itemlog\n");
  }, 30_000);

  it("refuses a repo outside $HOME, a non-repo, and a missing --repo", async () => {
    const outside = await mkdtemp(join(tmpdir(), "scaffolder-role-outside-"));
    cleanup.push(outside);
    gitInit(outside);
    await expect(
      buildProgram().parseAsync(
        [
          "--no-banner",
          "init",
          "--name",
          "demo-role",
          "--kind",
          "role-agent",
          "--repo",
          outside,
          "--no-install",
        ],
        { from: "user" },
      ),
    ).rejects.toThrow(/outside \$HOME/);
    expect(existsSync(join(outside, "team"))).toBe(false);

    const bare = await homeDir(".agent-scaffold-role-bare-");
    await expect(
      buildProgram().parseAsync(
        [
          "--no-banner",
          "init",
          "--name",
          "demo-role",
          "--kind",
          "role-agent",
          "--repo",
          bare,
          "--no-install",
        ],
        { from: "user" },
      ),
    ).rejects.toThrow(/not a git repository/);
    expect(existsSync(join(bare, "team"))).toBe(false);

    await expect(
      buildProgram().parseAsync(
        ["--no-banner", "init", "--name", "demo-role", "--kind", "role-agent", "--no-install"],
        { from: "user" },
      ),
    ).rejects.toThrow(/requires --repo/);
  }, 30_000);
});
