/**
 * The drift test every commander CLI owes, and the writer its `emit-usage.ts` calls.
 *
 * WHY THE TEST IS NEEDED BESIDE `check:usage`. `scripts/check-usage-freshness.mjs`
 * regenerates the man page and completions FROM `.usage.kdl` and byte-compares
 * those. It never asks whether `.usage.kdl` itself still matches commander. So a
 * flag whose help text changed in `cli.ts` with no re-emit leaves a stale spec, a
 * stale man page and stale completions that all agree with each other, and the
 * gate says OK. Measured 2026-09-21 on `logs`: `--host` help changed, no
 * regeneration, `check-usage-freshness` passed. `expectUsageSpecMatches` is the
 * other half: it compares the committed spec with what commander emits today.
 *
 * It throws node's `AssertionError` rather than calling a runner's `expect`, so it
 * has no test-framework dependency; Vitest still renders the line diff, because
 * the error carries `actual` and `expected`.
 */

import { AssertionError } from "node:assert";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { Command } from "commander";
import { emitUsageSpec, type UsageSpecOptions } from "./usage-spec.js";

// Not "strictEqual": for that operator node appends its own diff of the two
// strings to the message, and Vitest then prints a second, better one from
// `actual`/`expected`. Measured on node 24.15.0.
const OPERATOR = "===";

const toPath = (p: string | URL): string => (p instanceof URL ? fileURLToPath(p) : p);

/**
 * Where to tell a reader to run `mise run artifacts`: the spec's directory,
 * relative to the workspace root when one is found above it (`apps/logs`), and
 * absolute otherwise. A bare `.` would be accurate from the app's own cwd and
 * useless in a log read from anywhere else.
 */
export function appDirLabel(kdlPath: string | URL): string {
  const appDir = dirname(toPath(kdlPath));
  for (let dir = appDir; ; dir = dirname(dir)) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return relative(dir, appDir) || ".";
    if (dirname(dir) === dir) return appDir;
  }
}

/** Write the spec where `expectUsageSpecMatches` will read it. Returns the absolute path. */
export function writeUsageSpec(
  program: Command,
  kdlPath: string | URL,
  opts: UsageSpecOptions,
): string {
  const path = toPath(kdlPath);
  writeFileSync(path, emitUsageSpec(program, opts));
  return path;
}

/**
 * Fail unless the committed `.usage.kdl` is byte-identical to what `program`
 * emits today. The failure names the command that fixes it.
 */
export function expectUsageSpecMatches(
  program: Command,
  kdlPath: string | URL,
  opts: UsageSpecOptions,
): void {
  const path = toPath(kdlPath);
  const fix =
    `Regenerate: \`mise run artifacts\` in ${appDirLabel(kdlPath)}, ` +
    "then commit .usage.kdl, man/ and completions/ together.";
  const fresh = emitUsageSpec(program, opts);
  if (!existsSync(path)) {
    throw new AssertionError({
      message: `${path} does not exist, so nothing documents the ${program.name()} program. ${fix}`,
      actual: undefined,
      expected: fresh,
      operator: OPERATOR,
    });
  }
  const committed = readFileSync(path, "utf8");
  if (committed !== fresh) {
    throw new AssertionError({
      message:
        `${path} is not what commander emits from the ${program.name()} program today — ` +
        `the man page and completions built from it are stale too. ${fix}`,
      actual: committed,
      expected: fresh,
      operator: OPERATOR,
    });
  }
}
