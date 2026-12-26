/** Preflight checks. Add one per thing your tool needs from the machine. */

import { accessSync, constants, mkdirSync } from "node:fs";
import { getLogDirectory } from "@george43g/robustness";
import { z } from "zod";
import { defineCommand } from "../command.js";

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

const NODE_MAJOR = 24;

export function checkNode(version: string = process.versions.node): Check {
  const ok = Number.parseInt(version, 10) >= NODE_MAJOR;
  return {
    name: "node",
    ok,
    detail: ok ? version : `${version}; install Node ${NODE_MAJOR} or newer`,
  };
}

export function checkLogDir(dir: string = getLogDirectory()): Check {
  try {
    mkdirSync(dir, { recursive: true });
    accessSync(dir, constants.W_OK);
    return { name: "logs", ok: true, detail: dir };
  } catch (error) {
    return { name: "logs", ok: false, detail: `cannot write: ${(error as Error).message}` };
  }
}

export const doctor = defineCommand({
  name: "doctor",
  summary: "Check that this machine can run the tool",
  input: z.object({}),
  async run() {
    const checks = [checkNode(), checkLogDir()];
    return { ok: checks.every((check) => check.ok), checks };
  },
  text: ({ checks }) =>
    checks.map((c) => `${c.ok ? "ok" : "FAIL"} ${c.name}: ${c.detail}`).join("\n"),
  failed: ({ ok }) => !ok,
});
