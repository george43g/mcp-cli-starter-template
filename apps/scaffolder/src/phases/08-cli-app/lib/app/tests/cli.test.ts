/** The built bin, run the way an agent runs it: stdout is a pipe. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { CLI_NAME } from "../src/meta.js";

// Each test starts the bin a few times, which is slow while another app compiles.
vi.setConfig({ testTimeout: 30_000 });

const app = resolve(import.meta.dirname, "..");
const logs = mkdtempSync(join(tmpdir(), "cli-logs-"));
afterAll(() => rmSync(logs, { recursive: true, force: true }));

function run(...args: string[]) {
  return spawnSync(process.execPath, [join(app, "dist/cli.js"), ...args], {
    encoding: "utf8",
    timeout: 30_000,
    env: { ...process.env, EXAMPLE_CLI_LOG_DIR: logs },
  });
}

describe("output", () => {
  it("is text by default although stdout is a pipe, and shorter than JSON", () => {
    const text = run("list", app);
    const json = run("list", app, "--json");
    expect(text.stdout).toContain("package.json ");
    expect(() => JSON.parse(text.stdout)).toThrow();
    expect(JSON.parse(json.stdout).entries.length).toBeGreaterThan(0);
    expect(text.stdout.length).toBeLessThan(json.stdout.length / 3);
  });

  it("--human is the default by name, and --json wins over it", () => {
    expect(run("list", app, "--human").stdout).toBe(run("list", app).stdout);
    expect(JSON.parse(run("--human", "noop", "--input", "hi", "--json").stdout)).toEqual({
      output: "hi",
    });
  });
});

describe("the bin", () => {
  it("names itself in --help and passes its own doctor", () => {
    expect(run("--help").stdout.split("\n")[0]).toBe(`Usage: ${CLI_NAME} [options] [command]`);
    const doctor = run("doctor");
    expect(doctor.stdout).toContain("ok node:");
    expect(doctor.status).toBe(0);
  });

  it("fails with a reason on stderr and nothing on stdout", () => {
    for (const args of [
      ["list", join(app, "no-such-folder")],
      ["list", app, "--limit", "many"],
    ]) {
      const failed = run(...args);
      expect(failed.status).toBe(1);
      expect(failed.stdout).toBe("");
      expect(failed.stderr.trim()).not.toBe("");
    }
  });

  it("reads its own log variable, not another tool's", () => {
    run("noop", "--input", "hi");
    expect(readdirSync(logs).some((name) => name.startsWith(CLI_NAME))).toBe(true);
  });
});
