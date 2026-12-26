/** Demo list: what is in a folder. It is here to show how to keep a list short. */

import { lstat, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { defineCommand } from "../command.js";

interface Entry {
  name: string;
  path: string;
  kind: "file" | "dir" | "link" | "other";
  bytes: number;
  modified: string;
}

function size(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(1)}K` : `${(kb / 1024).toFixed(1)}M`;
}

export const list = defineCommand({
  name: "list",
  summary: "List a folder: one entry per line, name and size",
  input: z.object({
    dir: z.string().min(1).default(".").describe("Folder to list"),
    limit: z.coerce.number().int().min(0).default(50).describe("Most entries to show; 0 for all"),
  }),
  async run({ dir, limit }, { signal }) {
    const root = resolve(dir);
    const names = (await readdir(root)).sort();
    const entries: Entry[] = [];
    for (const name of limit === 0 ? names : names.slice(0, limit)) {
      signal.throwIfAborted();
      const path = join(root, name);
      const stat = await lstat(path);
      entries.push({
        name,
        path,
        kind: stat.isDirectory()
          ? "dir"
          : stat.isSymbolicLink()
            ? "link"
            : stat.isFile()
              ? "file"
              : "other",
        bytes: stat.size,
        modified: stat.mtime.toISOString(),
      });
    }
    return { dir: root, total: names.length, entries };
  },
  // The text form leaves out what the reader can work out (the full path) or
  // rarely needs (the date), and says so when the list was cut.
  text({ total, entries }) {
    if (total === 0) return "(empty)";
    const lines = entries.map((e) =>
      e.kind === "dir"
        ? `${e.name}/`
        : e.kind === "link"
          ? `${e.name}@`
          : `${e.name} ${size(e.bytes)}`,
    );
    const hidden = total - entries.length;
    if (hidden > 0) lines.push(`(${hidden} more; --limit 0 shows all ${total})`);
    return lines.join("\n");
  },
});
