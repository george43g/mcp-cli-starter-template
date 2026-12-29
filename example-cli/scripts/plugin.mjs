#!/usr/bin/env node

/**
 * Write the files that let Claude and ChatGPT install this repo's skill as a
 * plugin, or check that they are current.
 *
 *   node scripts/plugin.mjs [name]          write them (name: a folder in skills/)
 *   node scripts/plugin.mjs --check         fail when a plugin is out of date
 *   node scripts/plugin.mjs --install       install them in Claude Code and Codex
 *
 * The source is `skills/<name>/` and its SKILL.md description. The output is
 * `plugins/<name>/` and one marketplace file per vendor. Never edit those.
 *
 * - The skill is a real copy. Codex drops a symlink without an error, and
 *   installs a plugin with no skill in it.
 * - The plugin is its own folder. With the repo root as the plugin, Claude
 *   also loads the repo's own development settings for everyone who installs it.
 * - The manifests carry no version, so an update follows the commit. A copied
 *   version would be wrong after every release.
 * - There is no `bin/`: Claude's chat refuses a plugin that has one. The
 *   command is installed separately (llms-install.md).
 */

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const CLAUDE_MARKETPLACE = ".claude-plugin/marketplace.json";
const OPENAI_MARKETPLACE = ".agents/plugins/marketplace.json";

const json = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

/** The one-line `description:` in a SKILL.md's frontmatter. */
export function skillDescription(text, path) {
  const head = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  const value = head.match(/^description:[ \t]*(.+)$/m)?.[1]?.trim() ?? "";
  if (value === "" || /^[|>][+-]?$/.test(value)) {
    throw new Error(`${path}: write its description on one line, after "description:".`);
  }
  if (value.startsWith('"')) return JSON.parse(value);
  return value.startsWith("'") ? value.slice(1, -1).replaceAll("''", "'") : value;
}

/** Every generated file for these plugins: repo-relative path to content. */
export function pluginFiles(root, names) {
  const files = new Map();
  const plugins = names.map((name) => {
    const skill = join(root, "skills", name);
    const skillFile = `skills/${name}/SKILL.md`;
    if (!existsSync(join(root, skillFile))) {
      const found = foldersIn(join(root, "skills")).join(", ") || "none";
      throw new Error(
        `There is no ${skillFile}. Name a skill: pnpm plugin <name>. Found: ${found}.`,
      );
    }
    const description = skillDescription(readFileSync(join(root, skillFile), "utf8"), skillFile);
    const folder = `plugins/${name}`;
    for (const file of filesUnder(skill)) {
      const path = relative(skill, file).split(sep).join("/");
      files.set(`${folder}/skills/${name}/${path}`, readFileSync(file));
    }
    files.set(`${folder}/.claude-plugin/plugin.json`, json({ name, description }));
    files.set(
      `${folder}/plugin.json`,
      json({
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name,
        description,
        // The skill runs a command, so it needs an app that has this computer.
        extensions: { "com.openai": { requires_local_executor: true } },
      }),
    );
    return { name, description, folder: `./${folder}` };
  });
  const marketplace = marketplaceName(root);
  files.set(
    CLAUDE_MARKETPLACE,
    json({
      name: marketplace,
      owner: { name: marketplace },
      description: `Plugins from ${marketplace}.`,
      plugins: plugins.map(({ name, description, folder }) => ({
        name,
        source: folder,
        description,
      })),
    }),
  );
  files.set(
    OPENAI_MARKETPLACE,
    json({
      name: marketplace,
      interface: { displayName: marketplace },
      plugins: plugins.map(({ name, folder }) => ({
        name,
        source: { source: "local", path: folder },
        policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
        category: "Productivity",
      })),
    }),
  );
  return files;
}

/** The root package's name, without npm's scope or this template's suffix. */
function marketplaceName(root) {
  const { name } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  return name.replace(/^@[^/]+\//, "").replace(/-workspace$/, "");
}

function foldersIn(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** What differs between the files on disk and what they should be. */
export function drift(root, names) {
  const files = pluginFiles(root, names);
  const problems = [];
  for (const [path, content] of files) {
    if (!existsSync(join(root, path))) problems.push(`missing: ${path}`);
    else if (!readFileSync(join(root, path)).equals(content)) problems.push(`differs: ${path}`);
  }
  for (const file of filesUnder(join(root, "plugins"))) {
    const path = relative(root, file).split(sep).join("/");
    if (!files.has(path)) problems.push(`not generated: ${path}`);
  }
  return problems;
}

export function write(root, names) {
  const files = pluginFiles(root, names);
  for (const name of names) rmSync(join(root, "plugins", name), { recursive: true, force: true });
  for (const [path, content] of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return [...files.keys()];
}

/** Each client's own commands. `source` is a folder or a GitHub owner/repo. */
export function installCommands(source, marketplace, names) {
  return [
    ["claude", ["plugin", "marketplace", "add", source]],
    ...names.map((name) => ["claude", ["plugin", "install", `${name}@${marketplace}`]]),
    ["codex", ["plugin", "marketplace", "add", source]],
    ...names.map((name) => ["codex", ["plugin", "add", `${name}@${marketplace}`]]),
  ];
}

function install(root, names) {
  const missing = new Set();
  let failed = false;
  for (const [client, args] of installCommands(root, marketplaceName(root), names)) {
    if (missing.has(client)) continue;
    console.log(`$ ${[client, ...args].join(" ")}`);
    const result = spawnSync(client, args, { stdio: ["ignore", "inherit", "inherit"] });
    if (result.error?.code === "ENOENT") {
      console.log(`${client} is not installed: skipped.`);
      missing.add(client);
    } else if (result.status !== 0) failed = true;
  }
  console.log(`
The ChatGPT desktop app reads what Codex installed: restart it if it is open.
The Claude app can load the skill (Plugins, Add, Add marketplace), but its chats
can't run a command installed on this computer.`);
  return failed ? 1 : 0;
}

function main(args) {
  const root = resolve(import.meta.dirname, "..");
  const existing = foldersIn(join(root, "plugins"));
  if (args.includes("--check") || args.includes("--install")) {
    if (existing.length === 0) {
      console.log("No plugin in this repo. `pnpm plugin` makes one from its skill.");
      return args.includes("--install") ? 1 : 0;
    }
    const problems = drift(root, existing);
    if (problems.length > 0) {
      console.error(`${problems.join("\n")}\n\nFix: pnpm plugin, then commit the result.`);
      return 1;
    }
    if (args.includes("--install")) return install(root, existing);
    console.log(`Plugin files are current: ${existing.join(", ")}.`);
    return 0;
  }
  const asked = args[0] ?? (existing.length === 0 ? marketplaceName(root) : undefined);
  const names = [...new Set([...existing, ...(asked ? [asked] : [])])].sort();
  for (const path of write(root, names)) console.log(`wrote ${path}`);
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`plugin: ${error.message}`);
    process.exitCode = 1;
  }
}
