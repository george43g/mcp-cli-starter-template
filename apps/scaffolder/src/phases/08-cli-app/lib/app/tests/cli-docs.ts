/** Checks the commands shown in a Markdown file against the real program. */

import type { Command } from "commander";

/** Shell words of one line, up to the first pipe, `;`, `&&` or comment. */
function words(line: string): string[] {
  const out: string[] = [];
  for (const [word] of line.matchAll(/'[^']*'|"[^"]*"|<[^>]*>|\S+/g)) {
    if (/^(\||;|&&|#)/.test(word)) break;
    out.push(word.replace(/^['"]|['"]$/g, ""));
  }
  return out;
}

/** Lines of the bash blocks, and inline code: a table cell teaches a command too. */
function snippets(markdown: string): string[] {
  const prose = markdown.replace(/<!--[\s\S]*?-->/g, "");
  const blocks = [...prose.matchAll(/```(?:bash|sh)\n([\s\S]*?)```/g)].map((m) => m[1] ?? "");
  const inline = [...prose.replace(/```[\s\S]*?```/g, "").matchAll(/`([^`\n]+)`/g)].map(
    (m) => m[1] ?? "",
  );
  return [...blocks.flatMap((block) => block.split("\n")), ...inline];
}

/** How many commands were checked, and one message per command or flag that does not exist. */
export function checkDocumentedCommands(
  markdown: string,
  program: Command,
): { checked: number; problems: string[] } {
  const problems: string[] = [];
  let checked = 0;
  for (const line of snippets(markdown)) {
    const [bin, ...rest] = words(line.trim());
    if (bin !== program.name() || rest.length === 0) continue;
    checked += 1;
    const name = rest.find((word) => !word.startsWith("-"));
    const command = program.commands.find((c) => c.name() === name);
    if (name !== undefined && !command) problems.push(`no command "${name}": ${line.trim()}`);
    const known = new Set(["--help", "-h"]);
    for (const option of [...program.options, ...(command?.options ?? [])]) {
      if (option.long) known.add(option.long);
      if (option.short) known.add(option.short);
    }
    for (const word of rest) {
      const flag = word.split("=")[0] ?? word;
      if (/^--?[a-z]/i.test(flag) && !known.has(flag)) {
        problems.push(`no flag ${flag}: ${line.trim()}`);
      }
    }
  }
  return { checked, problems };
}
