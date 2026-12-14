/**
 * Load named skill folders into the SDK's in-memory catalog.
 *
 * Each directory is the folder that holds `SKILL.md`, not a parent of several
 * skills. Files are keyed `<folder name>/<relative path>` and read once, so a
 * later edit on disk does not change a session that is already open.
 *
 * Nothing here writes to stdout. A problem is a warning and a skip.
 */

import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { warn } from "@george43g/robustness";
import type { SkillCatalog } from "@modelcontextprotocol/server/ext/skills";

export async function loadSkillFolders(dirs: string[]): Promise<SkillCatalog | undefined> {
  if (process.env.MCP_DISABLE_SKILLS === "1") return undefined;
  const { SkillsExtension, memorySkillFiles } = await import(
    "@modelcontextprotocol/server/ext/skills"
  );

  const files: Record<string, Uint8Array> = {};
  for (const dir of dirs) {
    const folder = path.basename(dir);
    try {
      const root = await lstat(dir);
      if (root.isSymbolicLink()) {
        warn("skills_skip_symlink", { path: dir });
        continue;
      }
      if (!root.isDirectory()) {
        warn("skills_skip_not_directory", { path: dir });
        continue;
      }
      await collect(dir, folder, "", files);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") warn("skills_skip_missing", { path: dir });
      else warn("skills_skip_unreadable", { path: dir, message: (err as Error).message });
    }
  }

  if (Object.keys(files).length === 0) return undefined;

  try {
    const catalog = await SkillsExtension.load(memorySkillFiles(files), {
      onWarning: (warning) =>
        warn("skills_invalid", { path: warning.path, message: warning.message }),
    });
    if (catalog.entries.length === 0) return undefined;
    return catalog;
  } catch (err) {
    warn("skills_skip_invalid", { message: (err as Error).message });
    return undefined;
  }
}

async function collect(
  root: string,
  folder: string,
  rel: string,
  files: Record<string, Uint8Array>,
): Promise<void> {
  const abs = rel === "" ? root : path.join(root, rel);
  const names = await readdir(abs);
  for (const name of names) {
    const childRel = rel === "" ? name : path.join(rel, name);
    const childAbs = path.join(root, childRel);
    const st = await lstat(childAbs);
    if (st.isSymbolicLink()) {
      warn("skills_skip_symlink", { path: childAbs });
      continue;
    }
    if (st.isDirectory()) {
      await collect(root, folder, childRel, files);
      continue;
    }
    if (!st.isFile()) {
      warn("skills_skip_special", { path: childAbs });
      continue;
    }
    const key = `${folder}/${childRel.split(path.sep).join("/")}`;
    files[key] = new Uint8Array(await readFile(childAbs));
  }
}
