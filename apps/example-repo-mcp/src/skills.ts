/**
 * The app's own skill, loaded once per process.
 *
 * Repo-root `skills/` also holds maintainer skills. This names only
 * `example-repo`. A built package looks beside the bundle (`dist/skills/`);
 * a `tsx` run looks at the repo root. Missing or switched off: the kit
 * returns nothing and logs, and the server still starts.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSkillFolders } from "@george43g/mcp-kit";

const SKILL = "example-repo";

export function appSkillDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const bundled = path.join(here, "skills", SKILL);
  if (existsSync(bundled)) return bundled;
  return path.resolve(here, "..", "..", "..", "skills", SKILL);
}

let loaded: ReturnType<typeof loadSkillFolders> | undefined;

export function loadAppSkills(): ReturnType<typeof loadSkillFolders> {
  loaded ??= loadSkillFolders([appSkillDir()]);
  return loaded;
}
