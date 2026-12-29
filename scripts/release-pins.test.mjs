import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";

const ROOT = resolve(import.meta.dirname, "..");
const DIRS = [
  ".github/workflows",
  "apps/scaffolder/src/phases/12-ci-release/lib/.github/workflows",
  "example/.github/workflows",
  "example-cli/.github/workflows",
];

// A job that can publish must not run code its author can swap under a tag or
// a branch. GitHub's own `actions/*` are the exception.
describe("release workflows", () => {
  for (const dir of DIRS) {
    for (const file of readdirSync(join(ROOT, dir))) {
      const text = readFileSync(join(ROOT, dir, file), "utf8");
      if (!/^\s*id-token: write/m.test(text)) continue;
      it(`${dir}/${file} pins every third-party action to a commit`, () => {
        const loose = [...text.matchAll(/^\s*(?:- )?uses: (\S+)(.*)$/gm)]
          .filter(([, action]) => !action.startsWith("actions/"))
          .filter(([, action, rest]) => !/@[0-9a-f]{40}$/.test(action) || !/# v\d/.test(rest))
          .map(([, action]) => action);
        assert.deepEqual(loose, [], "pin to a full commit SHA, with its version in a comment");
      });
    }
  }
});
