/**
 * Repo skills: the source in `skills/<name>/`, plus one relative symlink per
 * install tree. Codex, opencode and Cursor read `.agents/skills/<name>`;
 * Claude Code reads only `.claude/skills/<name>`. Both point at
 * `../../skills/<name>`, the layout `link-repo-skills --check` (the
 * repo-scoped-skills skill) enforces and `npx skills add <repo>` discovers.
 *
 * The links are CREATED here rather than carried in `lib/`: build-templates
 * and the golden test walk regular files only, so a symlink under `lib/`
 * would silently never ship.
 *
 * Existing repos: until 2026-12-14 the source was stamped as a real directory
 * at `.agents/skills/<name>/`. A real directory in either install tree is left
 * exactly where it is. Writing a fresh `skills/<name>/` beside it would give
 * the repo a template and a tailored copy under one name, and they drift. The
 * caller skips it and the follow-up says how to move it.
 */

import { lstat } from "node:fs/promises";
import type { MigrationContext } from "../../core/migration.js";

export const SKILLS_DIR = "skills";
/** Where each tool looks; each entry is a link into SKILLS_DIR. */
export const INSTALL_DIRS = [".agents/skills", ".claude/skills"] as const;

/**
 * Generic skills this phase copied into every repo until 2026-12-14. They are
 * references of the mcp-starter-architect skill now. Every copy had drifted
 * from the template (DEFERRED #49).
 */
const RETIRED_SKILLS = ["mcp-tool-author", "pr-review-sop"] as const;
const ARCHITECT_URL =
  "https://github.com/george43g/mcp-cli-starter-template/tree/main/skills/mcp-starter-architect";

export interface LegacySkill {
  name: string;
  /** Where the skill already lives, relative to the repo root. */
  path: string;
}

/** Skill directory names under `skills/` in a list of target paths. */
export function skillNamesIn(targetPaths: Iterable<string>): string[] {
  const names = new Set<string>();
  const prefix = `${SKILLS_DIR}/`;
  for (const path of targetPaths) {
    if (!path.startsWith(prefix)) continue;
    const name = path.slice(prefix.length).split("/")[0];
    if (name) names.add(name);
  }
  return [...names].sort();
}

async function isRealDirectory(ctx: MigrationContext, relPath: string): Promise<boolean> {
  try {
    const stat = await lstat(ctx.fs.safe(relPath));
    return stat.isDirectory();
  } catch {
    return false;
  }
}

/** The install tree that holds a skill as a real directory, if one does. */
export async function findLegacySkill(
  ctx: MigrationContext,
  name: string,
): Promise<LegacySkill | undefined> {
  for (const dir of INSTALL_DIRS) {
    const path = `${dir}/${name}`;
    if (await isRealDirectory(ctx, path)) return { name, path };
  }
  return undefined;
}

export function legacyFollowUp(legacy: readonly LegacySkill[]): string | undefined {
  if (legacy.length === 0) return undefined;
  return (
    `Skills whose source is still in an install tree (${legacy.map((s) => s.path).join(", ")}): ` +
    `left in place. The source belongs in ${SKILLS_DIR}/<name>/. Set metadata.owner in each ` +
    "SKILL.md to this repo's directory name, then run link-repo-skills --migrate " +
    "(repo-scoped-skills); it moves them and links both trees."
  );
}

/** Copies of retired generic skills still in the repo. Reported, never deleted. */
export async function retiredFollowUp(ctx: MigrationContext): Promise<string | undefined> {
  const found: string[] = [];
  for (const name of RETIRED_SKILLS) {
    for (const dir of [SKILLS_DIR, ...INSTALL_DIRS]) {
      if (await isRealDirectory(ctx, `${dir}/${name}`)) found.push(`${dir}/${name}`);
    }
  }
  if (found.length === 0) return undefined;
  return (
    `Retired skill copies: ${found.join(", ")}. Move any edits of your own into this repo's docs, ` +
    "then delete them and their links. Both are references of the mcp-starter-architect skill " +
    `now: ${ARCHITECT_URL}`
  );
}

export interface SkillLinkResult {
  changed: string[];
  divergent: string[];
  /** Links the OS refused (Windows without Developer Mode or admin). */
  refused: string[];
}

const REFUSED_CODES = new Set(["EPERM", "EACCES", "ENOSYS"]);

/**
 * Link `<install tree>/<name>` → `../../skills/<name>` in both trees, for each
 * name whose source exists (or would, in a dry run).
 *
 * A refused symlink is reported, never thrown: the source is already written
 * and readable at `skills/<name>/`. On Windows symlink creation needs Developer
 * Mode or an elevated shell; a junction is not a fallback here, because Node
 * makes a junction's target absolute, which a clone elsewhere cannot resolve.
 */
export async function linkSkills(
  ctx: Pick<MigrationContext, "dryRun" | "fs">,
  names: readonly string[],
): Promise<SkillLinkResult> {
  const result: SkillLinkResult = { changed: [], divergent: [], refused: [] };
  for (const name of names) {
    const source = `${SKILLS_DIR}/${name}`;
    if (!ctx.dryRun && !ctx.fs.exists(`${source}/SKILL.md`)) continue;
    for (const dir of INSTALL_DIRS) {
      const link = `${dir}/${name}`;
      try {
        const outcome = await ctx.fs.symlink(`../../${source}`, link, "dir");
        if (outcome === "divergent-skipped") result.divergent.push(link);
        else if (outcome !== "unchanged") result.changed.push(link);
      } catch (error) {
        const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
        if (typeof code !== "string" || !REFUSED_CODES.has(code)) throw error;
        result.refused.push(`${link} (${code})`);
      }
    }
  }
  return result;
}

export function refusedFollowUp(refused: readonly string[]): string | undefined {
  if (refused.length === 0) return undefined;
  return (
    `Could not create ${refused.join(", ")}: this OS refused the symlink, so the ` +
    "tools that read that path do not see those skills. On Windows enable " +
    "Developer Mode, set `git config core.symlinks true`, then run link-repo-skills --apply."
  );
}
