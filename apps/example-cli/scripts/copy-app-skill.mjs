/**
 * Copy the app's own skill into dist/ so the npm package carries it.
 *
 * Runs after `vite build`, which empties dist/ first. The skill is at the repo
 * root (`skills/`) or beside the app.
 */

import { cpSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const app = resolve(import.meta.dirname, "..");
const from = [resolve(app, "../.."), app]
  .map((root) => join(root, "skills", "example-cli"))
  .find((dir) => existsSync(dir));

if (from) {
  cpSync(from, join(app, "dist", "skills", "example-cli"), { recursive: true });
} else {
  process.stderr.write("copy-app-skill: no skills/example-cli; dist carries no skill.\n");
}
