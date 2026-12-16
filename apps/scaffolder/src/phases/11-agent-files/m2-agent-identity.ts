/**
 * 11-agent-files/m2-agent-identity — the files that make a directory an agent home.
 *
 * Repo-agent only. A tool scaffold does not run this.
 *
 * Profile formats, looked up 2026-12-16. None of them has a home-path field.
 * The file lives in the home, and the body says to work there.
 *   - Claude Code subagents: https://code.claude.com/docs/en/sub-agents
 *     Required frontmatter: name, description. The body is the prompt.
 *   - opencode agents: https://opencode.ai/docs/agents/
 *     Frontmatter description, and mode. The body is the prompt.
 *   - GitHub Copilot custom agents: https://docs.github.com/en/copilot/reference/custom-agents-configuration
 *     File name `<name>.agent.md`. Frontmatter name and description. The body is the instructions.
 */

import { spawnSync } from "node:child_process";
import {
  appliedStatus,
  Migration,
  type MigrationContext,
  type MigrationResult,
} from "../../core/migration.js";
import { isRepoAgent, tildeMemoryDir } from "../../core/scaffold-kind.js";
import { requireRepoName } from "../../core/target-inspection.js";

export default class AgentIdentityMigration extends Migration {
  readonly id = "11-agent-files/m2-agent-identity";
  readonly title = "Agent identity: settings, memory, handoff, profiles, ledger";
  readonly appliesTo = "both" as const;
  override readonly existingPolicy = "safe-any-existing" as const;

  override async shouldRun(ctx: MigrationContext): Promise<boolean> {
    return isRepoAgent(ctx.config);
  }

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const name = requireRepoName(ctx.config);
    const memory = tildeMemoryDir(ctx.cwd);
    const files: Array<readonly [string, string]> = [
      ["AGENTS.md", agentsMd(name)],
      [".mcp.json", `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`],
      [".claude/settings.json", settingsJson(name, memory)],
      ["memory/.gitkeep", ""],
      ["docs/HANDOFF.md", handoffMd(name)],
      [`.claude/agents/${name}.md`, claudeAgent(name)],
      [`.opencode/agents/${name}.md`, opencodeAgent(name)],
      [`.github/agents/${name}.agent.md`, githubAgent(name)],
    ];

    const filesChanged: string[] = [];
    const filesDivergent: string[] = [];
    for (const [path, content] of files) {
      const outcome = await ctx.fs.writeIfChanged(path, content);
      if (outcome === "divergent-skipped") filesDivergent.push(path);
      else if (outcome !== "unchanged") filesChanged.push(path);
    }

    const followUps = [launchFollowUp(name, memory.replace(/\/memory$/, ""))];
    followUps.push(...(await installItemlog(ctx)));

    if (filesChanged.length === 0 && filesDivergent.length === 0) {
      return { status: "noop", followUps };
    }
    const result: MigrationResult = {
      status: appliedStatus(ctx.dryRun),
      followUps,
    };
    if (filesChanged.length > 0) result.filesChanged = filesChanged;
    if (filesDivergent.length > 0) result.filesDivergent = filesDivergent;
    return result;
  }
}

function agentsMd(name: string): string {
  return `# ${name}: agent instructions

> **Status: DRAFT.** The onboarder fills this in.

## What this agent is for

<One paragraph. Quote George's words with their date.>

## Authority

- May: <what this agent decides or writes>.
- May not: <what it must ask for>.
- Writes only in this repository.

## Identity

- Home is this repository. Bus name and inbox: \`${name}\`, \`ag-in-${name}\`.
- Items live in this repository's ledger. \`.claude/settings.json\` sets \`ITEMLOG_AGENT\` and \`BUS_AGENT\`, and points memory at \`memory/\`.
- This file names capabilities, never one tool's commands. Tool, model and host live in the launch file.

## Read first

1. This file.
2. The handoff: \`docs/HANDOFF.md\`.
`;
}

function handoffMd(name: string): string {
  return `# ${name} handoff

Checkpoints for \`${name}\`, written by the \`precompact\` tool. Never edit an old block.

## Checkpoint · ${name} · <YYYY-MM-DD>

### Start here

1. Read \`AGENTS.md\`.
2. Run \`itemlog summary\`. This agent's items live in this repository's ledger.

### State

Scaffolded. No work yet. The onboarder replaces this placeholder with what the agent is for.

- Launch steps not yet done: launch file merged, signing key provisioned, certificate issued.
`;
}

function settingsJson(name: string, memory: string): string {
  return `${JSON.stringify(
    {
      autoMemoryDirectory: memory,
      env: { BUS_AGENT: name, ITEMLOG_AGENT: name },
      permissions: { allow: [], deny: [] },
      hooks: {},
    },
    null,
    2,
  )}\n`;
}

/** What a tool's agent menu shows. The onboarder may sharpen it. */
function profileDescription(name: string): string {
  return `The ${name} agent. Its home is this repository; read its AGENTS.md first.`;
}

function claudeAgent(name: string): string {
  return `---
name: ${name}
description: ${profileDescription(name)}
---

Work in this home. Read AGENTS.md first.
`;
}

function opencodeAgent(name: string): string {
  return `---
description: ${profileDescription(name)}
mode: primary
---

Work in this home. Read AGENTS.md first.
`;
}

function githubAgent(name: string): string {
  return `---
name: ${name}
description: ${profileDescription(name)}
---

Work in this home. Read AGENTS.md first.
`;
}

function launchFollowUp(name: string, home: string): string {
  return (
    `Launch file is not written here (dotfiles is another repo). ` +
    `Add ~/dotfiles/agent-launch/${name}.toml:\n` +
    `# ${name}: launch flags for the agent that works in ${home}.\n` +
    `# The agent name is this file's stem.\n` +
    `# This file lives in ~/dotfiles/agent-launch/${name}.toml, not in the agent directory.\n` +
    `dir  = "${home}"\n` +
    `tool = "claude"\n` +
    `args = ["--dangerously-skip-permissions"]\n` +
    `note = "Created <YYYY-MM-DD>. The onboarder fills this in."\n`
  );
}

async function installItemlog(ctx: MigrationContext): Promise<string[]> {
  if (ctx.dryRun) {
    return ["Dry run: would run `itemlog install-hook` for the ledger merge driver."];
  }
  const ran = spawnSync("itemlog", ["install-hook"], {
    cwd: ctx.cwd,
    encoding: "utf8",
    env: process.env,
  });
  if (ran.error && (ran.error as NodeJS.ErrnoException).code === "ENOENT") {
    return [
      "itemlog is not on PATH. From this repo, run `itemlog install-hook` to add the ledger merge driver and the commit-msg check.",
    ];
  }
  if (ran.status !== 0) {
    const detail = (ran.stderr || ran.stdout || "itemlog install-hook failed").trim();
    return [`itemlog install-hook exited ${ran.status}: ${detail}`];
  }
  return [];
}
