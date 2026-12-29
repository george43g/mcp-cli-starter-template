/**
 * Golden-output drift test.
 *
 * The scaffolder's `src/phases/*\/lib\/**` directories hold verbatim copies
 * of the canonical sources under `apps/example-repo-mcp/`, `apps/rust-accel/`,
 * `packages/*`, `docs/`, `.github/`, etc. If someone edits a canonical file
 * without updating the corresponding lib/ copy (or vice versa), the
 * scaffolder will silently emit stale output. This test catches that drift.
 *
 * Mechanism: for every file in lib/, compute the canonical source path via
 * the LIB_TO_CANONICAL mapping, read both, byte-compare.
 *
 * NOTE: the walk is one-directional, lib/ → canonical. A canonical file with no
 * lib/ counterpart is NOT flagged — adding `packages/<new>/` never trips this
 * test. What IS caught is the reverse: deleting a canonical file while its lib/
 * mirror survives fails with "canonical file missing". (This comment previously
 * claimed new canonical files were flagged. They are not.)
 *
 * Substitution note: lib/ preserves `example-repo` and `@george43g` placeholders
 * (the scaffolder substitutes them at write time, not at copy time). The
 * canonical also has these placeholders. So byte equality should hold
 * directly — no reverse-substitution needed.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCAFFOLDER_ROOT = resolve(__dirname, "..");
const REPO_ROOT = resolve(SCAFFOLDER_ROOT, "../..");
const PHASES_DIR = resolve(SCAFFOLDER_ROOT, "src/phases");

/**
 * Per-phase lib/ → canonical path mapping. Each entry is:
 *   [<phase>/<lib-relative-path>, canonical-path-from-repo-root]
 *
 * The lib path is matched as a prefix; everything below it inherits the
 * canonical prefix in the same nested layout.
 *
 * If you ADD a new phase that ships verbatim source, append a mapping here.
 */
const LIB_TO_CANONICAL: ReadonlyArray<readonly [string, string]> = [
  // Only the two preset files live in lib/; vitest-config's package.json stays
  // inline in the migration because its scope is substituted per target.
  ["03-configs/lib/vitest-config", "packages/vitest-config"],
  // Same arrangement as vitest-config: the stamp module byte-mirrors, only
  // package.json stays inline in the migration because its scope is substituted.
  ["03-configs/lib/build-config", "packages/build-config"],
  ["07-shared-types/lib", "packages/shared-types"],
  ["08-app/lib", "apps/example-repo-mcp"],
  ["08-cli-app/lib/app", "apps/example-cli"],
  ["08-cli-app/lib/app-rs", "apps/example-cli-rs"],
  ["08-cli-app/lib/cargo/Cargo.lock", "Cargo.lock"],
  ["09-rust-accel/lib", "apps/rust-accel"],
  ["10-docs-readme/lib/docs", "docs"],
  // 10-docs-readme/lib/README.md is the CLONED-TOOL's README (with example-repo
  // placeholders). The repo root's README.md describes the scaffolder itself
  // — different content by design. Exempt from byte-equality check; see
  // EXEMPT_PATHS below.
  ["10-docs-readme/lib/LICENSE", "LICENSE"],
  ["10-docs-readme/lib/llms-install.md", "llms-install.md"],
  // check-stdout-purity is deliberately generic (it keys on the mcp-kit
  // dependency marker, not on repo names), so unlike check-docs-links the
  // stamped copy IS the canonical script and byte-equality is enforced.
  ["10-docs-readme/lib/scripts/check-stdout-purity.mjs", "scripts/check-stdout-purity.mjs"],
  // Same arrangement, and stamped for the same reason: release-tokens.yml
  // invoked this script in generated repos from the day it shipped, while the
  // script itself was never stamped — the job could only ever fail with
  // "Cannot find module". A claimed guard is worse than no guard. Generic (it
  // reads commit-message text and nothing repo-shaped), so byte-equality holds.
  ["10-docs-readme/lib/scripts/check-release-tokens.mjs", "scripts/check-release-tokens.mjs"],
  ["10-docs-readme/lib/scripts/lib/release-tokens.mjs", "scripts/lib/release-tokens.mjs"],
  // The gate-coverage pair (DEFERRED #52). The generated ci.yml runs
  // `node scripts/for-each-mcp-app.mjs` for its usage, pack and stress steps,
  // so both files must be stamped or those jobs die with "Cannot find module"
  // — the check-release-tokens lesson, one workflow later. Generic for the
  // same reason check-stdout-purity is: they key on the mcp-kit dependency
  // marker, nothing repo-shaped, so byte-equality holds.
  // NOT stamped, deliberately: scripts/pack-publishable.mjs and its
  // scripts/lib/publishable.mjs. A scaffolded repo publishes nothing out of
  // packages/ — it consumes the kits from npm — so it has no publishable set
  // to pack, and a stamped copy would name packages that do not exist there.
  ["10-docs-readme/lib/scripts/mcp-apps.mjs", "scripts/mcp-apps.mjs"],
  // Generic for the same reason: the skill-layout gate and the AGENTS.md chain
  // budget read only the tree they run in. check-docs-links.mjs (exempt above)
  // imports the chain module, so both repos enforce one implementation.
  ["10-docs-readme/lib/scripts/check-skills.mjs", "scripts/check-skills.mjs"],
  // Reads the repo's own skills/ and package name, so one copy serves every repo.
  ["10-docs-readme/lib/scripts/plugin.mjs", "scripts/plugin.mjs"],
  // TypeScript's --showConfig resolves the project graph; one generic guard
  // checks it in both this repo and every generated repo.
  ["10-docs-readme/lib/scripts/check-test-projects.mjs", "scripts/check-test-projects.mjs"],
  ["10-docs-readme/lib/scripts/lib/agents-chain.mjs", "scripts/lib/agents-chain.mjs"],
  ["10-docs-readme/lib/scripts/for-each-mcp-app.mjs", "scripts/for-each-mcp-app.mjs"],
  ["10-docs-readme/lib/scripts/lib/mcp-apps.mjs", "scripts/lib/mcp-apps.mjs"],
  ["11-agent-files/lib", "."],
  // Consumer CI intentionally omits the two meta-repo-only scaffolder drift steps.
  ["12-ci-release/lib/.github/workflows/ci.yml", "example/.github/workflows/ci.yml"],
  ["12-ci-release/lib", "."],
];

/**
 * Lib paths (relative to PHASES_DIR) that are KNOWN to diverge from their
 * canonical sibling — usually because the lib version is a template for
 * the cloned tool, while the canonical is the scaffolder repo's own.
 *
 * Adding entries here should always come with a comment justifying why.
 */
const EXEMPT_LIB_PATHS: ReadonlySet<string> = new Set([
  // Root README — see LIB_TO_CANONICAL comment.
  "10-docs-readme/lib/README.md",
  // Harness onboarding docs + guardrail. These are CLONED-TOOL templates whose
  // meta-repo canonical siblings are this repo's own live/self-referential
  // files — different content by design. The generated index/state/handoff are
  // authored for a freshly scaffolded repo; check-docs-links.mjs is genericized
  // (no apps/scaffolder scan roots, no scaffolder-only symlink pair). HANDOFF.md
  // and scripts/ have no LIB_TO_CANONICAL mapping at all, so the exempt-first
  // skip is what keeps them from tripping "no entry covers this path". Lib↔
  // example consistency stays enforced by the separate example/ sync check.
  "10-docs-readme/lib/docs/README.md",
  "10-docs-readme/lib/docs/PROJECT_STATE.md",
  "10-docs-readme/lib/docs/plans/README.md",
  "10-docs-readme/lib/HANDOFF.md",
  "10-docs-readme/lib/scripts/check-docs-links.mjs",
  // RELEASE.md's "Reusable package release" section is a runbook for THIS
  // repository's five-package npm OIDC pipeline — trusted-publisher identity,
  // the bootstrap sequence, why provenance is off for a private repo. A
  // generated tool ships a single-package, disabled-by-default `release.yml`
  // and no `release-packages.yml`, so that section is actively wrong guidance
  // downstream; the lib copy ends at "Monorepo multi-package release". Same
  // rationale as the docs/PROJECT_STATE.md exemption above.
  "10-docs-readme/lib/docs/RELEASE.md",
  // AGENTS.md at the repo root describes the SCAFFOLDER (the meta-tool);
  // the lib copy is the CLONED-TOOL's agent guide with example-repo placeholders.
  // Different content by design.
  // Stored as AGENTS.md.tmpl so no tool loads the template as live
  // instructions (DEFERRED #51); build-templates emits it as AGENTS.md.
  "11-agent-files/lib/AGENTS.md.tmpl",
  // The meta-repo's MCP client configs follow the dotfiles convention
  // (.mcp.json is canonical; .cursor/mcp.json symlinks to it; opencode.json's
  // mcp key is rendered from it — see the root AGENTS.md "MCP servers"
  // section). The lib copies are the CLONED-TOOL's starter MCP config.
  // Different content by design.
  "11-agent-files/lib/.cursor/mcp.json",
  "11-agent-files/lib/opencode.json",
  // The meta-repo's readme-check.yml carries a scaffolder-specific exclusion
  // (`grep -v '/lib/'`) so that syncing a canonical change into its golden
  // lib/ mirror under apps/scaffolder/src/phases/*/lib/** doesn't trip the
  // "source changed but README didn't" gate. That exclusion is meaningless —
  // and mildly wrong (src/lib/ is legitimate source) — in a generated repo,
  // which has no lib/ mirrors, so the lib copy ships the standard check.
  // Different content by design.
  "12-ci-release/lib/.github/workflows/readme-check.yml",
]);

/** Whole folders of generated-repo text, checked by CI's example-cli sync step instead. */
const EXEMPT_LIB_PREFIXES: readonly string[] = ["08-cli-app/lib/repo/"];

/** `relative` with `/` on every OS — the table and exemptions are POSIX keys. */
function posixRel(from: string, to: string): string {
  return relative(from, to).split(sep).join("/");
}

async function walkFiles(root: string, acc: string[] = []): Promise<string[]> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) await walkFiles(full, acc);
    else if (entry.isFile()) acc.push(full);
  }
  return acc;
}

/**
 * A lib/ file stored as `<name>.tmpl` is the template of `<name>` — the suffix
 * keeps tools from treating it as live config (see TEMPLATE_SUFFIX in
 * scripts/build-templates.mjs, which strips it the same way).
 */
const TEMPLATE_SUFFIX = ".tmpl";

/** Resolve a lib/ absolute path to its canonical absolute path. */
function libToCanonical(libAbs: string): string | undefined {
  const rawRel = posixRel(PHASES_DIR, libAbs); // e.g. "08-app/lib/src/cli.ts"
  const libRel = rawRel.endsWith(TEMPLATE_SUFFIX)
    ? rawRel.slice(0, -TEMPLATE_SUFFIX.length)
    : rawRel;
  // Find the longest matching prefix in the table.
  let best: { libPrefix: string; canonical: string } | undefined;
  for (const [libPrefix, canonical] of LIB_TO_CANONICAL) {
    if (libRel === libPrefix || libRel.startsWith(`${libPrefix}/`)) {
      if (!best || libPrefix.length > best.libPrefix.length) {
        best = { libPrefix, canonical };
      }
    }
  }
  if (!best) return undefined;
  const tail = libRel === best.libPrefix ? "" : libRel.slice(best.libPrefix.length + 1);
  const canonicalRel =
    best.canonical === "." ? tail : tail ? `${best.canonical}/${tail}` : best.canonical;
  return resolve(REPO_ROOT, canonicalRel);
}

describe("lib/ is template text, not a live TypeScript project", () => {
  it("ships no file an editor would adopt as a project config", async () => {
    // A lib/tsconfig.json makes the editor's TypeScript server treat the whole
    // template tree as a project: type errors on template text, and project
    // references that only resolve inside a generated repo. Store it as
    // `tsconfig.json.tmpl` instead — build-templates strips the suffix.
    // src/phases/tsconfig.json (noCheck, referenced by no build) is what
    // keeps lib/ files out of an error-reporting inferred project instead.
    const offenders = (await walkFiles(PHASES_DIR))
      .map((f) => posixRel(PHASES_DIR, f))
      .filter((rel) => /^\d{2}-[^/]+\/lib\//.test(rel))
      .filter((rel) => /(^|\/)(tsconfig|jsconfig)\.json$/.test(rel));
    expect(offenders).toEqual([]);
  });
});

describe("golden-output drift", () => {
  it("every lib/ file matches its canonical source byte-for-byte", async () => {
    const allLibFiles = await walkFiles(PHASES_DIR);
    // Only files under *\/lib\/** count — phase index.ts and migration files are not lib.
    const libFiles = allLibFiles.filter((f) => {
      const rel = posixRel(PHASES_DIR, f);
      return /^\d{2}-[^/]+\/lib(\/|$)/.test(rel);
    });

    expect(libFiles.length).toBeGreaterThan(0); // sanity

    const mismatches: Array<{ lib: string; canonical: string; reason: string }> = [];

    for (const libAbs of libFiles) {
      const libRel = posixRel(PHASES_DIR, libAbs);
      if (EXEMPT_LIB_PATHS.has(libRel)) continue;
      if (EXEMPT_LIB_PREFIXES.some((prefix) => libRel.startsWith(prefix))) continue;
      const canonicalAbs = libToCanonical(libAbs);
      if (!canonicalAbs) {
        mismatches.push({
          lib: relative(REPO_ROOT, libAbs),
          canonical: "(no mapping)",
          reason: "no LIB_TO_CANONICAL entry covers this path",
        });
        continue;
      }
      if (!existsSync(canonicalAbs)) {
        mismatches.push({
          lib: relative(REPO_ROOT, libAbs),
          canonical: relative(REPO_ROOT, canonicalAbs),
          reason: "canonical file missing — was it deleted from the live tree?",
        });
        continue;
      }
      const [libBuf, canonicalBuf] = await Promise.all([readFile(libAbs), readFile(canonicalAbs)]);
      if (!libBuf.equals(canonicalBuf)) {
        mismatches.push({
          lib: relative(REPO_ROOT, libAbs),
          canonical: relative(REPO_ROOT, canonicalAbs),
          reason: `byte mismatch (lib ${libBuf.length}B vs canonical ${canonicalBuf.length}B)`,
        });
      }
    }

    if (mismatches.length > 0) {
      const detail = mismatches
        .map((m) => `  • ${m.lib}\n    ↔ ${m.canonical}\n    ${m.reason}`)
        .join("\n");
      throw new Error(
        `golden-output drift detected (${mismatches.length} mismatch(es)):\n${detail}\n\n` +
          `Fix: re-copy the canonical file into the matching lib/ path, OR update the canonical to match.\n` +
          `Run \`pnpm --filter @george43g/mcp-scaffold build:templates\` after fixing.`,
      );
    }
  });

  // The walk above goes lib/ → canonical, so a file added to the app alone
  // would never reach a generated repo, and nothing would say so.
  it.each([
    ["apps/example-cli", "08-cli-app/lib/app"],
    ["apps/example-cli-rs", "08-cli-app/lib/app-rs"],
  ])("every tracked file of %s has a template", async (source, lib) => {
    const app = resolve(REPO_ROOT, source);
    const tracked = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard"],
      {
        cwd: app,
        encoding: "utf8",
      },
    );
    const missing = tracked
      .split("\n")
      .filter((path) => path !== "" && existsSync(join(app, path)))
      .filter((path) => {
        const copy = resolve(PHASES_DIR, lib, path);
        return !existsSync(copy) && !existsSync(`${copy}${TEMPLATE_SUFFIX}`);
      });
    expect(missing).toEqual([]);
  });
});
