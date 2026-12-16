/**
 * 11-agent-files/m3-role-home — `<repo>/team/<role>/` inside an existing repo.
 *
 * The text is the executive's onboarding template, in role-lib/, word for word.
 * It is not under lib/: that directory is the tool's golden surface, and
 * porting it would stamp a role home into every tool scaffold.
 * Substitutions: `<role>` filled in, `~/repos/executive` replaced by this
 * repo's ~/ path, and a line that names check:harness or ORG-CHART.md kept
 * only when this repo has that task or file. CLAUDE.md.txt is a hand-copy
 * note and is not written; CLAUDE.md is the relative link.
 */

import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  appliedStatus,
  Migration,
  type MigrationContext,
  type MigrationResult,
} from "../../core/migration.js";
import { isRoleAgent, tildeMemoryDir, tildePath } from "../../core/scaffold-kind.js";
import { requireRepoName } from "../../core/target-inspection.js";
import { loadTemplate } from "../../generated/templates.js";
import {
  claudeAgent,
  githubAgent,
  launchNotice,
  opencodeAgent,
  profileDescription,
  settingsJson,
} from "./agent-profile.js";

const ROLE_LIB = "11-agent-files/role-lib/";
const ITEMLOG_ATTR = "docs/itemlog*.rec merge=itemlog";

export default class RoleHomeMigration extends Migration {
  readonly id = "11-agent-files/m3-role-home";
  readonly title = "Role home under team/<role>/, profiles at the repo root";
  readonly appliesTo = "both" as const;
  override readonly existingPolicy = "safe-any-existing" as const;

  override async shouldRun(ctx: MigrationContext): Promise<boolean> {
    return isRoleAgent(ctx.config);
  }

  async apply(ctx: MigrationContext): Promise<MigrationResult> {
    const role = requireRepoName(ctx.config);
    const roleRel = `team/${role}`;
    const memory = tildeMemoryDir(join(ctx.cwd, roleRel));
    const repoTilde = tildePath(ctx.cwd);
    const keepChart = ctx.fs.exists("team/ORG-CHART.md");
    const keepRouter = ctx.fs.exists("AGENTS.md");
    const keepHarness = hasCheckHarness(ctx.cwd);

    const description = profileDescription(role, `team/${role}/`);
    const body = `Work in team/${role}/. Read its AGENTS.md first.`;
    const files: Array<readonly [string, string]> = [
      [`${roleRel}/AGENTS.md`, renderAgents(template("AGENTS.md"), role, keepRouter, keepChart)],
      [`${roleRel}/.mcp.json`, template(".mcp.json")],
      [`${roleRel}/.claude/settings.json`, settingsJson(role, memory)],
      [
        `${roleRel}/.claude/README.md`,
        renderReadme(template(".claude/README.md"), repoTilde, basename(ctx.cwd), keepHarness),
      ],
      [`${roleRel}/memory/.gitkeep`, template("memory/.gitkeep")],
      [`${roleRel}/docs/HANDOFF.md`, renderHandoff(template("docs/HANDOFF.md"), role, keepChart)],
      [
        `${roleRel}/docs/itemlog.rec.note.md`,
        renderLedgerNote(template("docs/itemlog.rec.note.md"), role),
      ],
      [
        `${roleRel}/.agents/skills/README.md`,
        template(".agents/skills/README.md").replaceAll("<role>", role),
      ],
      [`.claude/agents/${role}.md`, claudeAgent(role, description, body)],
      [`.opencode/agents/${role}.md`, opencodeAgent(description, body)],
      [`.github/agents/${role}.agent.md`, githubAgent(role, description, body)],
    ];

    const filesChanged: string[] = [];
    const filesDivergent: string[] = [];
    const record = (path: string, outcome: string) => {
      if (outcome === "divergent-skipped") filesDivergent.push(path);
      else if (outcome !== "unchanged") filesChanged.push(path);
    };
    for (const [path, content] of files) {
      record(path, await ctx.fs.writeIfChanged(path, content));
    }
    record(`${roleRel}/CLAUDE.md`, await ctx.fs.symlink("AGENTS.md", `${roleRel}/CLAUDE.md`));

    const attributes = withItemlogAttr(await ctx.fs.read(".gitattributes"));
    if (attributes !== undefined) {
      record(".gitattributes", await ctx.fs.writeIfChanged(".gitattributes", attributes));
    }

    const followUps = [
      launchNotice(role, renderLaunch(template("launch-file.example.toml"), role, repoTilde)),
    ];
    if (filesChanged.length === 0 && filesDivergent.length === 0) {
      return { status: "noop", followUps };
    }
    const result: MigrationResult = { status: appliedStatus(ctx.dryRun), followUps };
    if (filesChanged.length > 0) result.filesChanged = filesChanged;
    if (filesDivergent.length > 0) result.filesDivergent = filesDivergent;
    return result;
  }
}

function template(name: string): string {
  return loadTemplate(`${ROLE_LIB}${name}`);
}

function renderAgents(raw: string, role: string, keepRouter: boolean, keepChart: boolean): string {
  const items: string[] = [];
  if (keepRouter) items.push("The root router: `../../AGENTS.md`.");
  if (keepChart) items.push("The org chart: `../ORG-CHART.md`.");
  items.push("This role's handoff: `docs/HANDOFF.md`.");
  const section = `## Read first\n\n${items.map((line, i) => `${i + 1}. ${line}`).join("\n")}\n`;
  return raw.replaceAll("<role>", role).replace(/## Read first\n[\s\S]*$/, section);
}

function renderHandoff(raw: string, role: string, keepChart: boolean): string {
  let text = raw.replaceAll("<role>", role);
  if (!keepChart) text = text.replace(", then `../../ORG-CHART.md`", "");
  return text;
}

function renderReadme(
  raw: string,
  repoTilde: string,
  repoName: string,
  keepHarness: boolean,
): string {
  let text = raw
    .replaceAll("~/repos/executive", repoTilde)
    .replaceAll("the executive's memory", "this repository's memory")
    .replaceAll("`executive@<host>`", `\`${repoName}@<host>\``)
    .replace(
      ", such as the secretary's `SessionStart` hook\n  in `team/secretary/.claude/settings.json`",
      "",
    );
  if (!keepHarness) text = text.replace(" `check:harness` fails without the first.", "");
  return text;
}

function renderLedgerNote(raw: string, role: string): string {
  return raw
    .replaceAll("<role>", role)
    .replace("the executive root's", "the repository root's")
    .replace(" The secretary works this way.", "")
    .replace(
      " That is open question 2 in the onboarding proposal. Delete this note\nwhen copying the template.",
      "",
    );
}

function renderLaunch(raw: string, role: string, repoTilde: string): string {
  return raw.replaceAll("~/repos/executive", repoTilde).replaceAll("<role>", role);
}

function hasCheckHarness(repo: string): boolean {
  const misePath = join(repo, "mise.toml");
  if (existsSync(misePath)) {
    const mise = readFileSync(misePath, "utf8");
    if (/\[tasks\.(?:"check:harness"|check:harness)\]/.test(mise)) return true;
    if (/tasks\.(?:"check:harness"|check:harness)\s*=/.test(mise)) return true;
  }
  const pkgPath = join(repo, "package.json");
  if (!existsSync(pkgPath)) return false;
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { scripts?: Record<string, unknown> };
    return typeof pkg.scripts?.["check:harness"] === "string";
  } catch {
    return false;
  }
}

/** Append the ledger merge line. Undefined means a line already covers it. */
export function withItemlogAttr(existing: string | undefined): string | undefined {
  if (existing !== undefined && itemlogCovered(existing)) return undefined;
  const base = existing ?? "";
  const sep = base.length === 0 || base.endsWith("\n") ? "" : "\n";
  return `${base}${sep}${ITEMLOG_ATTR}\n`;
}

function itemlogCovered(text: string): boolean {
  return text.split("\n").some((line) => {
    const trimmed = line.trim();
    return (
      trimmed.startsWith("docs/itemlog") &&
      trimmed.includes("merge=itemlog") &&
      !trimmed.startsWith("#")
    );
  });
}
