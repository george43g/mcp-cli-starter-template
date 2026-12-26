/** App identity, read from package.json so a release bump needs no second edit. */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

interface PackageJson {
  name: string;
  version: string;
  description: string;
  bin: Record<string, string>;
}

// One level up from both src/ and dist/.
const pkg = JSON.parse(readFileSync(resolve(here, "../package.json"), "utf8")) as PackageJson;

/** The command a user types: read from `bin`, never derived from the package name. */
export const CLI_NAME = Object.keys(pkg.bin)[0] as string;
export const APP_DESCRIPTION = pkg.description;

/** Substituted by Vite's `define`; genuinely undefined in a `tsx` run. */
declare const __BUILD_STAMP__: string | undefined;

/**
 * `<semver>+<count>.<sha>[.dirty]`. Semver moves only on release, so it cannot
 * tell two builds between releases apart. A built file reports the stamp baked
 * into it; only a source run asks git.
 */
export function buildStamp(): string {
  if (typeof __BUILD_STAMP__ === "string" && __BUILD_STAMP__.length > 0) return __BUILD_STAMP__;
  try {
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: here,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    const sha = git("rev-parse", "--short=7", "HEAD");
    // A shallow clone reports a small, believable, wrong count.
    const shallow = git("rev-parse", "--is-shallow-repository") === "true";
    const count = shallow ? "0" : git("rev-list", "--count", "HEAD");
    return `${pkg.version}+${count}.${sha}${git("status", "--porcelain") ? ".dirty" : ""}`;
  } catch {
    return pkg.version;
  }
}
