/** With no server, the skill is the interface: what it names must exist. */

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCli } from "../src/cli.js";
import { CLI_NAME } from "../src/meta.js";
import { checkDocumentedCommands } from "./cli-docs.js";

const app = resolve(import.meta.dirname, "..");
// The same two places scripts/copy-app-skill.mjs looks.
const file = [resolve(app, "../.."), app]
  .map((root) => join(root, "skills", CLI_NAME, "SKILL.md"))
  .find((path) => existsSync(path));

describe("the skill", () => {
  const skill = file ? readFileSync(file, "utf8") : "";

  it("names only commands and flags the program has", () => {
    const { checked, problems } = checkDocumentedCommands(skill, buildCli());
    expect(checked, "found no commands to check").toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  it("names every command", () => {
    for (const command of buildCli().commands) {
      expect(skill).toContain(`${CLI_NAME} ${command.name()}`);
    }
  });
});

describe("checkDocumentedCommands", () => {
  it("catches a wrong command and a wrong flag, in a block and inline", () => {
    const bad = `\`\`\`bash\n${CLI_NAME} lst --human\n\`\`\`\n\nRun \`${CLI_NAME} list --nope\`.`;
    expect(checkDocumentedCommands(bad, buildCli()).problems).toHaveLength(2);
  });
});
