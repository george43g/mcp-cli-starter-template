import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  assertValidRepoName,
  type Config,
  type PackageManager,
  type ToolLanguage,
} from "./config.js";
import type { ApplyMode } from "./migration.js";

export type PackageMetadataStatus = "missing" | "malformed" | "nameless" | "invalid-name" | "valid";
export type TargetProfile = "fresh" | "starter-existing" | "generic-existing";

export interface TargetInspection {
  packageMetadataStatus: PackageMetadataStatus;
  packageName?: string;
  packageScripts: Readonly<Record<string, string>>;
  repoName: string;
  repoNameSource: "explicit" | "mcp-app" | "cli-app" | "package.json" | "fallback";
  /** Which name was chosen and why, when the choice was not obvious. Printed. */
  repoNameNote?: string;
  packageManager: PackageManager;
  packageManagerSource: "explicit" | "package.json" | "lockfile" | "default";
  starterLayout: boolean;
  /** An existing repo generated without a server that has not gained one. */
  cliOnly?: boolean;
  /** What a CLI-only repo's tool is written in. Set with `cliOnly`. */
  cliLanguage?: ToolLanguage;
  profile: TargetProfile;
  fallbackWarning?: string;
}

export interface InspectTargetOptions {
  cwd: string;
  mode: ApplyMode;
  explicitName?: string | undefined;
  explicitPackageManager?: PackageManager | undefined;
}

export function requireRepoName(config: Config): string {
  const name = config.global.repoName.peek();
  if (name === undefined) {
    throw new Error("Invariant violation: repoName was not populated during target inspection");
  }
  return name;
}

interface ParsedPackageJson {
  status: PackageMetadataStatus;
  name?: string;
  packageManager?: PackageManager | undefined;
  scripts: Record<string, string>;
}

const STARTER_MARKERS = ["apps", "packages", "turbo.json", "pnpm-workspace.yaml"] as const;

export async function inspectTarget(options: InspectTargetOptions): Promise<TargetInspection> {
  const pkg = await readPackageJson(options.cwd);
  const mcpApps = options.mode === "existing" ? mcpAppNames(options.cwd) : [];
  const cliApp =
    options.mode === "existing" && mcpApps.length === 0 ? findCliApp(options.cwd, pkg) : undefined;
  const resolvedName = resolveRepoName(options.explicitName, pkg, mcpApps, cliApp?.name);
  const resolvedPackageManager = resolvePackageManager(options, pkg);
  const starterLayout = STARTER_MARKERS.every((marker) => existsSync(join(options.cwd, marker)));

  const inspection: TargetInspection = {
    packageMetadataStatus:
      resolvedName.source === "fallback" && pkg.status === "valid" ? "invalid-name" : pkg.status,
    packageScripts: pkg.scripts,
    repoName: resolvedName.name,
    repoNameSource: resolvedName.source,
    packageManager: resolvedPackageManager.value,
    packageManagerSource: resolvedPackageManager.source,
    starterLayout,
    profile:
      options.mode === "new" ? "fresh" : starterLayout ? "starter-existing" : "generic-existing",
  };
  if (cliApp !== undefined) {
    inspection.cliOnly = true;
    inspection.cliLanguage = cliApp.language;
  }
  if (pkg.name) inspection.packageName = pkg.name;
  if (resolvedName.warning) inspection.fallbackWarning = resolvedName.warning;
  if (resolvedName.note) inspection.repoNameNote = resolvedName.note;
  return inspection;
}

/** Package names of apps/* workspaces that depend on mcp-kit — the MCP-app marker. */
function mcpAppNames(cwd: string): Array<{ dir: string; name: string }> {
  let kids: import("node:fs").Dirent[];
  try {
    kids = readdirSync(join(cwd, "apps"), { withFileTypes: true });
  } catch {
    return [];
  }
  const found: Array<{ dir: string; name: string }> = [];
  for (const kid of kids) {
    if (!kid.isDirectory()) continue;
    try {
      const p = JSON.parse(readFileSync(join(cwd, "apps", kid.name, "package.json"), "utf8"));
      const deps = { ...p.dependencies, ...p.devDependencies, ...p.peerDependencies };
      if ("@george43g/mcp-kit" in deps && typeof p.name === "string" && p.name.length > 0) {
        found.push({ dir: kid.name, name: p.name });
      }
    } catch {
      // no manifest — not an app workspace
    }
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The app of a repo generated CLI-only: root `<name>-workspace`, and an
 * apps/<name> that uses cli-kit, or is a crate that uses clap. Only asked when
 * no app depends on mcp-kit.
 */
function findCliApp(
  cwd: string,
  pkg: ParsedPackageJson,
): { name: string; language: ToolLanguage } | undefined {
  const name = pkg.name?.match(/^(.+)-workspace$/)?.[1];
  if (name === undefined) return undefined;
  if (usesClap(cwd, name)) return { name, language: "rust" };
  try {
    const app = JSON.parse(readFileSync(join(cwd, "apps", name, "package.json"), "utf8"));
    if (!("@george43g/cli-kit" in (app.dependencies ?? {}))) return undefined;
    return { name, language: usesClap(cwd, `${name}-rs`) ? "both" : "ts" };
  } catch {
    return undefined;
  }
}

function usesClap(cwd: string, app: string): boolean {
  try {
    return /^clap\b/m.test(readFileSync(join(cwd, "apps", app, "Cargo.toml"), "utf8"));
  } catch {
    return false;
  }
}

function resolveRepoName(
  explicitName: string | undefined,
  pkg: ParsedPackageJson,
  mcpApps: Array<{ dir: string; name: string }>,
  cliApp: string | undefined,
): { name: string; source: TargetInspection["repoNameSource"]; warning?: string; note?: string } {
  if (explicitName !== undefined) {
    assertValidRepoName(explicitName);
    return { name: explicitName, source: "explicit" };
  }

  if (cliApp !== undefined) return { name: cliApp, source: "cli-app" };

  // EXISTING MODE, ONE MCP APP: that app is the tool the templates describe.
  // A repo generated before names went verbatim has root `foo` and its app at
  // apps/foo-mcp; the root name would re-stamp every app path as apps/foo.
  const only = mcpApps.length === 1 ? mcpApps[0] : undefined;
  if (only) {
    const unscoped = only.name.slice(only.name.lastIndexOf("/") + 1);
    try {
      assertValidRepoName(unscoped);
      return {
        name: unscoped,
        source: "mcp-app",
        note: `Tool name "${unscoped}" taken from apps/${only.dir} (${only.name}), the one workspace that depends on @george43g/mcp-kit.`,
      };
    } catch {
      // fall through to the root package name
    }
  }
  const several =
    mcpApps.length > 1
      ? `${mcpApps.length} apps depend on @george43g/mcp-kit (${mcpApps.map((a) => a.name).join(", ")}), so none is THE tool; pass --name to pick one.`
      : undefined;

  if (pkg.status === "valid" && pkg.name) {
    const unscoped = pkg.name.includes("/")
      ? pkg.name.slice(pkg.name.lastIndexOf("/") + 1)
      : pkg.name;
    // Verbatim: `@scope/foo-mcp` is the tool `foo-mcp`. Stripping the suffix
    // here would point every app path the templates generate at apps/foo/,
    // which is not where the app lives.
    try {
      assertValidRepoName(unscoped);
      return several
        ? {
            name: unscoped,
            source: "package.json",
            note: `Tool name "${unscoped}" taken from the root package.json: ${several}`,
          }
        : { name: unscoped, source: "package.json" };
    } catch {
      return fallbackName(
        "package.json contains a name that cannot produce a valid kebab-case tool name",
      );
    }
  }

  const reason =
    pkg.status === "missing"
      ? "package.json is missing"
      : pkg.status === "malformed"
        ? "package.json is malformed"
        : pkg.status === "nameless"
          ? "package.json has no string name"
          : "package.json contains an invalid package name";
  return fallbackName(reason);
}

function fallbackName(reason: string): {
  name: string;
  source: "fallback";
  warning: string;
} {
  return {
    name: "mcp-starter",
    source: "fallback",
    warning: `TARGET NAME FALLBACK: ${reason}; using 'mcp-starter'. Pass --name <kebab-case-name> to override.`,
  };
}

function resolvePackageManager(
  options: InspectTargetOptions,
  pkg: ParsedPackageJson,
): {
  value: PackageManager;
  source: TargetInspection["packageManagerSource"];
} {
  if (options.explicitPackageManager) {
    return { value: options.explicitPackageManager, source: "explicit" };
  }
  if (pkg.packageManager) return { value: pkg.packageManager, source: "package.json" };

  const lockfiles: ReadonlyArray<readonly [string, PackageManager]> = [
    ["pnpm-lock.yaml", "pnpm"],
    ["package-lock.json", "npm"],
    ["npm-shrinkwrap.json", "npm"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
  ];
  for (const [lockfile, manager] of lockfiles) {
    if (existsSync(join(options.cwd, lockfile))) return { value: manager, source: "lockfile" };
  }

  // An existing package.json with no lockfile and no packageManager field is
  // npm's by default. With no package.json there is nothing to detect: every
  // manifest this run writes is pnpm's, so claiming an npm repo was detected
  // (as it did for a docs-only tree) is false.
  return {
    value: options.mode === "existing" && pkg.status !== "missing" ? "npm" : "pnpm",
    source: "default",
  };
}

async function readPackageJson(cwd: string): Promise<ParsedPackageJson> {
  let raw: string;
  try {
    raw = await readFile(join(cwd, "package.json"), "utf8");
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    if (code === "ENOENT") return { status: "missing", scripts: {} };
    throw error;
  }

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { status: "malformed", scripts: {} };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { status: "malformed", scripts: {} };
  }

  const record = value as Record<string, unknown>;
  const scripts: Record<string, string> = {};
  if (record.scripts && typeof record.scripts === "object" && !Array.isArray(record.scripts)) {
    for (const [name, command] of Object.entries(record.scripts as Record<string, unknown>)) {
      if (typeof command === "string") scripts[name] = command;
    }
  }
  const packageManager = parsePackageManager(record.packageManager);
  if (record.name === undefined || record.name === "") {
    return { status: "nameless", packageManager, scripts };
  }
  if (typeof record.name !== "string") {
    return { status: "invalid-name", packageManager, scripts };
  }
  return { status: "valid", name: record.name, packageManager, scripts };
}

function parsePackageManager(value: unknown): PackageManager | undefined {
  if (typeof value !== "string") return undefined;
  const manager = value.split("@", 1)[0];
  return manager === "pnpm" || manager === "npm" || manager === "bun" ? manager : undefined;
}
