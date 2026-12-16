/**
 * `init --kind`. `tool` is today's scaffold. `repo-agent` is a fleet agent
 * home with no Node package. `role-agent` is a later change.
 */

import { homedir } from "node:os";
import { isAbsolute, relative, resolve } from "node:path";
import type { Config } from "./config.js";

export type ScaffoldKind = "tool" | "repo-agent";

export const REPO_AGENT_SKIP_PHASES: ReadonlySet<string> = new Set([
  "03-configs",
  "07-shared-types",
  "08-app",
  "09-rust-accel",
  "10-docs-readme",
  "12-ci-release",
]);

export function assertScaffoldKind(value: string): asserts value is ScaffoldKind {
  if (value !== "tool" && value !== "repo-agent") {
    throw new Error(
      `Invalid --kind "${value}". Expected tool or repo-agent. role-agent is a later change.`,
    );
  }
}

export function scaffoldKind(config: Config): ScaffoldKind {
  return config.global.kind.peek() ?? "tool";
}

export function isRepoAgent(config: Config): boolean {
  return scaffoldKind(config) === "repo-agent";
}

/**
 * `~/`-relative path to `<target>/memory`. Claude Code accepts only an
 * absolute path or a `~/` path for autoMemoryDirectory, and this repo does
 * not commit an absolute one. A target outside $HOME cannot be written that way.
 */
export function tildeMemoryDir(target: string): string {
  const home = homedir();
  const rel = relative(home, resolve(target));
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(
      `repo-agent target ${resolve(target)} is outside $HOME (${home}). ` +
        "autoMemoryDirectory has to be a ~/ path, and an absolute path cannot be committed. " +
        "Choose a directory inside your home.",
    );
  }
  return `~/${rel}/memory`;
}
