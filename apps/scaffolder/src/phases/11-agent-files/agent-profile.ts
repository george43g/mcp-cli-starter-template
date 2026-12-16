/**
 * Profile files shared by a repo-agent and a role-agent.
 *
 * Formats, looked up 2026-12-16. None of them has a home-path field.
 *   - Claude Code subagents: https://code.claude.com/docs/en/sub-agents
 *     Required frontmatter: name, description. The body is the prompt.
 *   - opencode agents: https://opencode.ai/docs/agents/
 *     Frontmatter description, and mode. The body is the prompt.
 *   - GitHub Copilot custom agents: https://docs.github.com/en/copilot/reference/custom-agents-configuration
 *     File name `<name>.agent.md`. Frontmatter name and description. The body is the instructions.
 */

/** What a tool's agent menu shows. `home` is a sentence fragment, not a path field. */
export function profileDescription(name: string, home: string): string {
  return `The ${name} agent. Its home is ${home}; read its AGENTS.md first.`;
}

export function settingsJson(name: string, memory: string): string {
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

export function claudeAgent(name: string, description: string, body: string): string {
  return `---
name: ${name}
description: ${description}
---

${body}
`;
}

export function opencodeAgent(description: string, body: string): string {
  return `---
description: ${description}
mode: primary
---

${body}
`;
}

export function githubAgent(name: string, description: string, body: string): string {
  return `---
name: ${name}
description: ${description}
---

${body}
`;
}

/** Printed, never written. dotfiles is another repo. */
export function launchNotice(name: string, body: string): string {
  return (
    `Launch file is not written here (dotfiles is another repo). ` +
    `Add ~/dotfiles/agent-launch/${name}.toml:\n${body}`
  );
}

export function repoAgentLaunchBody(name: string, home: string): string {
  return (
    `# ${name}: launch flags for the agent that works in ${home}.\n` +
    `# The agent name is this file's stem.\n` +
    `# This file lives in ~/dotfiles/agent-launch/${name}.toml, not in the agent directory.\n` +
    `dir  = "${home}"\n` +
    `tool = "claude"\n` +
    `args = ["--dangerously-skip-permissions"]\n` +
    `note = "Created <YYYY-MM-DD>. The onboarder fills this in."\n`
  );
}
