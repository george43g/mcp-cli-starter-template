import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { drift, installCommands, pluginFiles, skillDescription, write } from "./plugin.mjs";

const SCRIPT = fileURLToPath(new URL("./plugin.mjs", import.meta.url));

function repo(files = {}) {
  const root = mkdtempSync(join(tmpdir(), "plugin-"));
  const all = {
    "package.json": '{ "name": "tool-workspace" }',
    "skills/tool/SKILL.md":
      "---\nname: tool\ndescription: Use when: testing.\n---\n\nRun `tool`.\n",
    "skills/tool/references/more.md": "More.\n",
    ...files,
  };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  cpSync(SCRIPT, join(root, "scripts/plugin.mjs"));
  return root;
}

const run = (root, ...args) =>
  spawnSync(process.execPath, [join(root, "scripts/plugin.mjs"), ...args], { encoding: "utf8" });
const read = (root, path) => JSON.parse(readFileSync(join(root, path), "utf8"));

describe("plugin files", () => {
  it("writes both manifests, both marketplaces and a real copy of the skill", () => {
    const root = repo();
    assert.equal(run(root).status, 0);
    for (const path of ["plugins/tool/.claude-plugin/plugin.json", "plugins/tool/plugin.json"]) {
      const manifest = read(root, path);
      assert.equal(manifest.name, "tool");
      assert.equal(manifest.description, "Use when: testing.");
      assert.equal(manifest.version, undefined);
    }
    assert.equal(read(root, ".claude-plugin/marketplace.json").plugins[0].source, "./plugins/tool");
    assert.equal(
      read(root, ".agents/plugins/marketplace.json").plugins[0].source.path,
      "./plugins/tool",
    );
    const copy = join(root, "plugins/tool/skills/tool");
    assert.ok(lstatSync(copy).isDirectory());
    assert.equal(readFileSync(join(copy, "references/more.md"), "utf8"), "More.\n");
    assert.equal(run(root, "--check").status, 0);
  });

  it("fails the check when the skill, a manifest or a stray file differs", () => {
    const root = repo();
    write(root, ["tool"]);
    assert.deepEqual(drift(root, ["tool"]), []);
    writeFileSync(join(root, "skills/tool/references/more.md"), "Changed.\n");
    writeFileSync(join(root, "plugins/tool/plugin.json"), "{}\n");
    writeFileSync(join(root, "plugins/tool/.mcp.json"), "{}\n");
    assert.deepEqual(drift(root, ["tool"]).sort(), [
      "differs: plugins/tool/plugin.json",
      "differs: plugins/tool/skills/tool/references/more.md",
      "not generated: plugins/tool/.mcp.json",
    ]);
    const result = run(root, "--check");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Fix: pnpm plugin/);
  });

  it("passes the check in a repo that has no plugin", () => {
    const result = run(repo(), "--check");
    assert.equal(result.status, 0);
    assert.match(result.stdout, /No plugin in this repo/);
  });

  it("keeps the plugins a repo already has when it adds another", () => {
    const root = repo({ "skills/other/SKILL.md": "---\nname: other\ndescription: Other.\n---\n" });
    run(root);
    assert.equal(run(root, "other").status, 0);
    const { plugins } = read(root, ".claude-plugin/marketplace.json");
    assert.deepEqual(
      plugins.map(({ name }) => name),
      ["other", "tool"],
    );
    assert.equal(run(root, "--check").status, 0);
  });

  it("names the skill it cannot find", () => {
    const result = run(repo(), "absent");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /no skills\/absent\/SKILL\.md.*Found: tool\./);
  });

  it("reads plain and quoted descriptions, and refuses a folded one", () => {
    const text = (line) => `---\nname: x\n${line}\n---\n`;
    assert.equal(skillDescription(text('description: "a \\"b\\""')), 'a "b"');
    assert.equal(skillDescription(text("description: 'it''s'")), "it's");
    assert.throws(() => skillDescription(text("description: >-\n  a"), "p"), /one line/);
    assert.throws(() => skillDescription(text("other: a"), "p"), /one line/);
  });

  it("installs with each client's own commands", () => {
    assert.deepEqual(
      installCommands("/repo", "tool", ["tool"]).map((command) => command.flat().join(" ")),
      [
        "claude plugin marketplace add /repo",
        "claude plugin install tool@tool",
        "codex plugin marketplace add /repo",
        "codex plugin add tool@tool",
      ],
    );
  });

  it("never writes a server or a bin folder", () => {
    const paths = [...pluginFiles(repo(), ["tool"]).keys()];
    assert.ok(!paths.some((path) => /mcp\.json$|\/bin\//.test(path)));
  });
});
