/**
 * `init --kind`. `tool` is today's scaffold. `repo-agent` is a fleet agent
 * home with no Node package. `role-agent` is `team/<role>/` inside an
 * existing git repo.
 */

import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Config, ScaffoldKind } from "./config.js";

export type { ScaffoldKind };

export const REPO_AGENT_SKIP_PHASES: ReadonlySet<string> = new Set([
  "03-configs",
  "07-shared-types",
  "08-app",
  "08-cli-app",
  "09-rust-accel",
  "10-docs-readme",
  "12-ci-release",
]);

export function assertScaffoldKind(value: string): asserts value is ScaffoldKind {
  if (value !== "tool" && value !== "repo-agent" && value !== "role-agent") {
    throw new Error(`Invalid --kind "${value}". Expected tool, repo-agent, or role-agent.`);
  }
}

export function scaffoldKind(config: Config): ScaffoldKind {
  return config.global.kind.peek() ?? "tool";
}

export function isRepoAgent(config: Config): boolean {
  return scaffoldKind(config) === "repo-agent";
}

export function isRoleAgent(config: Config): boolean {
  return scaffoldKind(config) === "role-agent";
}

/**
 * `--repo` for role-agent: an existing git repository root under $HOME.
 * A role home does not run git init, and it is not a subdirectory.
 */
export function assertGitRepoRoot(repo: string): string {
  const resolved = resolve(repo);
  assertInsideHome(resolved);
  const ran = spawnSync("git", ["-C", resolved, "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  });
  if (ran.status !== 0) {
    throw new Error(
      `--repo ${resolved} is not a git repository. role-agent writes into an existing repo and does not run git init.`,
    );
  }
  const top = resolve(ran.stdout.trim());
  if (top !== resolved) {
    throw new Error(
      `--repo must be the repository root (${top}). role-agent writes team/<role>/ there.`,
    );
  }
  return resolved;
}

/**
 * `~/`-relative path to `<target>/memory`. Claude Code accepts only an
 * absolute path or a `~/` path for autoMemoryDirectory, and this repo does
 * not commit an absolute one. A target outside $HOME cannot be written that way.
 */
export function tildePath(target: string): string {
  const home = homedir();
  const resolved = resolve(target);
  const rel = relative(home, resolved);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(
      `scaffold target ${resolved} is outside $HOME (${home}). ` +
        "autoMemoryDirectory has to be a ~/ path, and an absolute path cannot be committed. " +
        "Choose a directory inside your home.",
    );
  }
  return `~/${rel.split(sep).join("/")}`;
}

export function tildeMemoryDir(target: string): string {
  return `${tildePath(target)}/memory`;
}

function assertInsideHome(target: string): void {
  tildePath(target);
}
