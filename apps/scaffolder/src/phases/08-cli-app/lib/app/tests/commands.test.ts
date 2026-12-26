import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkLogDir, checkNode, doctor } from "../src/commands/doctor.js";
import { list } from "../src/commands/list.js";
import { noop } from "../src/commands/noop.js";

const signal = new AbortController().signal;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "commands-"));
  mkdirSync(join(dir, "sub"));
  writeFileSync(join(dir, "a.txt"), "hello");
  writeFileSync(join(dir, "big.bin"), Buffer.alloc(2048));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("list", () => {
  it("prints one short line per entry", async () => {
    const data = await list.run(list.input.parse({ dir }), { signal });
    expect(list.text(data)).toBe("a.txt 5B\nbig.bin 2.0K\nsub/");
  });

  it("says how many entries the limit left out", async () => {
    const data = await list.run(list.input.parse({ dir, limit: "1" }), { signal });
    expect(data.entries).toHaveLength(1);
    expect(list.text(data)).toBe("a.txt 5B\n(2 more; --limit 0 shows all 3)");
  });

  it("shows everything for limit 0, and names an empty folder", async () => {
    const all = await list.run(list.input.parse({ dir, limit: "0" }), { signal });
    expect(all.entries).toHaveLength(3);
    const empty = await list.run(list.input.parse({ dir: join(dir, "sub") }), { signal });
    expect(list.text(empty)).toBe("(empty)");
  });

  it("stops when the signal is aborted", async () => {
    await expect(
      list.run(list.input.parse({ dir }), { signal: AbortSignal.abort() }),
    ).rejects.toThrow(/abort/i);
  });
});

describe("noop", () => {
  it("echoes, upper-cased on request", async () => {
    expect(await noop.run(noop.input.parse({ input: "hi" }), { signal })).toEqual({ output: "hi" });
    const data = await noop.run(noop.input.parse({ input: "hi", upper: true }), { signal });
    expect(noop.text(data)).toBe("HI");
  });
});

describe("doctor", () => {
  it("names the check that fails and how to fix it", () => {
    const old = checkNode("20.1.0");
    expect(old.ok).toBe(false);
    expect(old.detail).toContain("install Node 24");
    // A file where the folder should be cannot be written into on any OS.
    expect(checkLogDir(join(dir, "a.txt", "logs")).ok).toBe(false);
    const data = { ok: false, checks: [old] };
    expect(doctor.failed?.(data)).toBe(true);
    expect(doctor.text(data)).toMatch(/^FAIL node:/);
  });
});
