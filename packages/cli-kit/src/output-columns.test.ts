/**
 * Column priority, plain style, and colour-off tables.
 * The plain-string case is frozen from printTable before this change.
 */

import { createRequire } from "node:module";
import { stripVTControlCharacters } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disableColors } from "./color.js";
import { printTable, type TableColumn } from "./output.js";

const stringWidth: (value: string) => number = createRequire(
  createRequire(import.meta.url).resolve("cli-table3"),
)("string-width");

const ENV = ["NO_COLOR", "FORCE_COLOR"] as const;
let saved: Record<string, string | undefined>;
let savedTTY: boolean | undefined;
let savedColumns: PropertyDescriptor | undefined;

function setTTY(value: boolean, columns?: number): void {
  Object.defineProperty(process.stdout, "isTTY", { value, configurable: true });
  if (columns === undefined) Reflect.deleteProperty(process.stdout, "columns");
  else Object.defineProperty(process.stdout, "columns", { value: columns, configurable: true });
}

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));
  for (const key of ENV) delete process.env[key];
  savedTTY = process.stdout.isTTY;
  savedColumns = Object.getOwnPropertyDescriptor(process.stdout, "columns");
});

afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  Object.defineProperty(process.stdout, "isTTY", { value: savedTTY, configurable: true });
  if (savedColumns) Object.defineProperty(process.stdout, "columns", savedColumns);
  else Reflect.deleteProperty(process.stdout, "columns");
  vi.unstubAllEnvs();
});

function capture(fn: () => void): string {
  let out = "";
  const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    out += String(chunk);
    return true;
  });
  try {
    fn();
  } finally {
    spy.mockRestore();
  }
  return out;
}

function render<T>(
  items: T[],
  spec: {
    head: Array<string | TableColumn>;
    rows: (item: T) => Array<string | number>;
    style?: "grid" | "plain";
  },
  columns: number | undefined,
  tty: boolean,
): string {
  setTTY(tty, columns);
  return capture(() => printTable(items, spec));
}

function displayWidth(text: string): number {
  let width = 0;
  for (const char of stripVTControlCharacters(text)) {
    const cp = char.codePointAt(0) ?? 0;
    width += cp >= 0x2e80 && cp <= 0xa4cf ? 2 : 1;
  }
  return width;
}

const WIDE = {
  head: ["agent", "state", "detail"],
  rows: (row: { agent: string; state: string; detail: string }) => [
    row.agent,
    row.state,
    row.detail,
  ],
};
const wideRows = [
  { agent: "fleet-stack", state: "working", detail: "x".repeat(120) },
  { agent: "recall", state: "idle", detail: "short" },
];

/** Raw bytes of the string-head table at 80 columns, captured before column specs existed. */
const FROZEN_80 =
  "\u001b[90m┌─────────────\u001b[39m\u001b[90m┬─────────\u001b[39m\u001b[90m┬──────────────────────────────────────────────────────┐\u001b[39m\n" +
  "\u001b[90m│\u001b[39m\u001b[36m agent       \u001b[39m\u001b[90m│\u001b[39m\u001b[36m state   \u001b[39m\u001b[90m│\u001b[39m\u001b[36m detail                                               \u001b[39m\u001b[90m│\u001b[39m\n" +
  "\u001b[90m├─────────────\u001b[39m\u001b[90m┼─────────\u001b[39m\u001b[90m┼──────────────────────────────────────────────────────┤\u001b[39m\n" +
  "\u001b[90m│\u001b[39m fleet-stack \u001b[90m│\u001b[39m working \u001b[90m│\u001b[39m xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx… \u001b[90m│\u001b[39m\n" +
  "\u001b[90m├─────────────\u001b[39m\u001b[90m┼─────────\u001b[39m\u001b[90m┼──────────────────────────────────────────────────────┤\u001b[39m\n" +
  "\u001b[90m│\u001b[39m recall      \u001b[90m│\u001b[39m idle    \u001b[90m│\u001b[39m short                                                \u001b[90m│\u001b[39m\n" +
  "\u001b[90m└─────────────\u001b[39m\u001b[90m┴─────────\u001b[39m\u001b[90m┴──────────────────────────────────────────────────────┘\u001b[39m\n";

interface Row {
  name: string;
  state: string;
  pid: number;
  host: string;
  cwd: string;
  cpu: number;
  mem: number;
  age: string;
  task: string;
  repo: string;
  branch: string;
  inbox: string;
  status: string;
}

const HEADS: TableColumn[] = [
  { label: "name", keep: true },
  { label: "state", priority: 40 },
  { label: "pid", priority: 1, align: "right" },
  { label: "host", priority: 2 },
  { label: "cwd", priority: 3 },
  { label: "cpu", priority: 4, align: "right" },
  { label: "mem", priority: 5, align: "right" },
  { label: "age", priority: 6 },
  { label: "task", priority: 20 },
  { label: "repo", priority: 7 },
  { label: "branch", priority: 8 },
  { label: "inbox", priority: 9 },
  { label: "status", priority: 10 },
];

const ROWS: Row[] = [
  {
    name: "fleet-stack",
    state: "working",
    pid: 4821,
    host: "gmac.local",
    cwd: "/Users/george/repos/fleet-stack",
    cpu: 12,
    mem: 80,
    age: "2h",
    task: "holding fleet list until the table fits",
    repo: "mcp-cli-starter-template",
    branch: "feat/cli-kit-table-columns",
    inbox: "ag-in-fleet-stack",
    status: "idle",
  },
  {
    name: "recall",
    state: "idle",
    pid: 91,
    host: "gmac.local",
    cwd: "/Users/george/repos/recall",
    cpu: 3,
    mem: 40,
    age: "5m",
    task: "reading the ledger",
    repo: "recall",
    branch: "main",
    inbox: "ag-in-recall",
    status: "working",
  },
];

const MANY = {
  head: HEADS,
  rows: (row: Row) =>
    [
      row.name,
      row.state,
      row.pid,
      row.host,
      row.cwd,
      row.cpu,
      row.mem,
      row.age,
      row.task,
      row.repo,
      row.branch,
      row.inbox,
      row.status,
    ] as Array<string | number>,
};

describe("plain-string heads stay byte-identical", () => {
  it("matches the frozen 80-column rendering", () => {
    const out = render(wideRows, WIDE, 80, true);
    // The colour library emits nothing when CI is set, so the codes are
    // compared only when it actually painted. The visible cells stay put.
    expect(stripVTControlCharacters(out)).toBe(stripVTControlCharacters(FROZEN_80));
    if (out.includes("\u001b")) expect(out).toBe(FROZEN_80);
  });

  it("matches an explicit grid style to the default", () => {
    expect(render(wideRows, { ...WIDE, style: "grid" }, 80, true)).toBe(
      render(wideRows, WIDE, 80, true),
    );
  });
});

describe("dropping columns", () => {
  it("hides the lowest priority first and names them in spec order", () => {
    const out = stripVTControlCharacters(render(ROWS, MANY, 80, true));
    const hidden = out.trimEnd().split("\n").at(-1) ?? "";
    expect(hidden.startsWith("hidden: ")).toBe(true);
    expect(hidden).toContain("widen the window to see them");
    expect(hidden.indexOf("pid")).toBeLessThan(hidden.indexOf("host"));
    expect(out).toContain("fleet-stack");
    const body = out.trimEnd().split("\n").slice(0, -1).join("\n");
    expect(body).not.toContain("4821");
    expect(body).not.toContain("gmac.local");
  });

  it("never hides a keep column, even when every column is marked keep", () => {
    const head = HEADS.map((column) => ({ ...column, keep: true }));
    const out = stripVTControlCharacters(render(ROWS, { ...MANY, head }, 80, true));
    expect(out).not.toContain("hidden:");
    // Thirteen columns: twelve junctions on the top rule. Nothing was dropped.
    expect(out.trimEnd().split("\n")[0]?.split("┬")).toHaveLength(13);
  });

  it("still prints one line per row on a 10-column terminal", () => {
    const out = stripVTControlCharacters(render(ROWS, MANY, 10, true));
    const lines = out.trimEnd().split("\n");
    expect(lines.at(-1)).toMatch(/^hidden: /);
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(10);
    expect(out).toContain("…");
  });
});

describe("a keep column longer than the readable floor", () => {
  // From fleet-stack's real `fleet list`: names were cut to 12 characters while
  // less important columns stayed on screen.
  const AGENTS = {
    head: [
      { label: "name", keep: true },
      { label: "state" },
      { label: "kind", priority: 1 },
      { label: "seen", priority: 2 },
      { label: "model", priority: 3 },
    ],
    rows: (name: string) => [name, "running", "tui", "2 minutes ago", "claude-opus-5-5"],
  };
  const names = ["fleet-stack-codex", "fleet-stack-grok", "mcp-starter-template"];

  it.each(["grid", "plain"] as const)("stays whole while a column can still go (%s)", (style) => {
    for (const columns of [80, 60, 50, 40]) {
      const out = stripVTControlCharacters(render(names, { ...AGENTS, style }, columns, true));
      for (const name of names) expect(out, `${columns} columns`).toContain(name);
      for (const line of out.split("\n")) expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    }
  });

  it("drops the hint before it cuts the hidden names", () => {
    const out = render(names, { ...AGENTS, style: "plain" }, 40, true)
      .trimEnd()
      .split("\n");
    expect(out.at(-1)).toBe("hidden: kind, seen, model");
  });
});

describe("plain style", () => {
  it("has no borders and no trailing spaces", () => {
    const spec = {
      head: ["name", { label: "n", align: "right" as const }],
      rows: (row: { name: string; n: number }) => [row.name, row.n],
      style: "plain" as const,
    };
    const out = render([{ name: "ab", n: 1 }], spec, 80, true);
    expect(out).not.toContain("┌");
    expect(out).not.toContain("│");
    expect(
      out
        .split("\n")
        .filter((line) => line.length > 0)
        .every((line) => line === line.trimEnd()),
    ).toBe(true);
    const [head, row] = stripVTControlCharacters(out).trimEnd().split("\n");
    expect(head?.lastIndexOf("n")).toBe(row?.lastIndexOf("1"));
  });
});

describe("colour and pipes", () => {
  it("emits no colour codes when NO_COLOR is set, borders included", () => {
    process.env.NO_COLOR = "1";
    expect(render(wideRows, WIDE, 80, true)).not.toContain("\u001b");
  });

  it("emits no colour codes after disableColors()", () => {
    disableColors();
    expect(render(ROWS, MANY, 120, true)).not.toContain("\u001b");
  });

  it("drops nothing and cuts nothing when piped", () => {
    const out = stripVTControlCharacters(render(ROWS, MANY, 80, false));
    expect(out).not.toContain("hidden:");
    expect(out).toContain("/Users/george/repos/fleet-stack");
    expect(out).toContain("holding fleet list until the table fits");
  });

  it("does not count ANSI or a wide character as one column", () => {
    const spec = {
      head: ["name", "detail"],
      rows: (row: { name: string; detail: string }) => [row.name, row.detail],
    };
    const colored = render(
      [{ name: "recall", detail: `\u001b[32m${"ok".repeat(40)}\u001b[0m` }],
      spec,
      40,
      true,
    );
    for (const line of stripVTControlCharacters(colored).trimEnd().split("\n")) {
      expect(displayWidth(line)).toBeLessThanOrEqual(40);
    }
    const wide = stripVTControlCharacters(
      render(
        [{ name: "recall", detail: "\u6f22".repeat(40) }],
        { ...spec, style: "plain" },
        30,
        true,
      ),
    );
    for (const line of wide.trimEnd().split("\n"))
      expect(displayWidth(line)).toBeLessThanOrEqual(30);
    expect(wide).toContain("\u6f22");
  });
});

describe("13-column golden", () => {
  function table(style: "grid" | "plain", columns: number): string {
    return stripVTControlCharacters(render(ROWS, { ...MANY, style }, columns, true));
  }
  const grid80 =
    "┌─────────────┬─────────┬──────────────┬──────────────┬──────────────┬─────────┐\n│ name        │ state   │ task         │ branch       │ inbox        │ status  │\n├─────────────┼─────────┼──────────────┼──────────────┼──────────────┼─────────┤\n│ fleet-stack │ working │ holding fle… │ feat/cli-ki… │ ag-in-fleet… │ idle    │\n├─────────────┼─────────┼──────────────┼──────────────┼──────────────┼─────────┤\n│ recall      │ idle    │ reading the… │ main         │ ag-in-recall │ working │\n└─────────────┴─────────┴──────────────┴──────────────┴──────────────┴─────────┘\nhidden: pid, host, cwd, cpu, mem, age, repo (widen the window to see them)\n";
  it("grid at 80", () => {
    const out = table("grid", 80);
    expect(out).toBe(grid80);
    for (const line of out.trimEnd().split("\n")) {
      if (line.startsWith("hidden:")) expect(line.length).toBeLessThanOrEqual(80);
      else expect(line.length).toBe(80);
    }
  });
  const grid120 =
    "┌─────────────┬─────────┬─────────────┬─────┬─────┬─────┬─────────────┬────────────┬────────────┬────────────┬─────────┐\n│ name        │ state   │ cwd         │ cpu │ mem │ age │ task        │ repo       │ branch     │ inbox      │ status  │\n├─────────────┼─────────┼─────────────┼─────┼─────┼─────┼─────────────┼────────────┼────────────┼────────────┼─────────┤\n│ fleet-stack │ working │ /Users/geo… │  12 │  80 │ 2h  │ holding fl… │ mcp-cli-s… │ feat/cli-… │ ag-in-fle… │ idle    │\n├─────────────┼─────────┼─────────────┼─────┼─────┼─────┼─────────────┼────────────┼────────────┼────────────┼─────────┤\n│ recall      │ idle    │ /Users/geo… │   3 │  40 │ 5m  │ reading th… │ recall     │ main       │ ag-in-rec… │ working │\n└─────────────┴─────────┴─────────────┴─────┴─────┴─────┴─────────────┴────────────┴────────────┴────────────┴─────────┘\nhidden: pid, host (widen the window to see them)\n";
  it("grid at 120", () => {
    const out = table("grid", 120);
    expect(out).toBe(grid120);
    for (const line of out.trimEnd().split("\n")) {
      if (line.startsWith("hidden:")) expect(line.length).toBeLessThanOrEqual(120);
      else expect(line.length).toBe(120);
    }
  });
  const grid200 =
    "┌─────────────┬─────────┬──────┬────────────┬──────────────────────────┬─────┬─────┬─────┬──────────────────────────┬──────────────────────────┬─────────────────────────┬───────────────────┬─────────┐\n│ name        │ state   │  pid │ host       │ cwd                      │ cpu │ mem │ age │ task                     │ repo                     │ branch                  │ inbox             │ status  │\n├─────────────┼─────────┼──────┼────────────┼──────────────────────────┼─────┼─────┼─────┼──────────────────────────┼──────────────────────────┼─────────────────────────┼───────────────────┼─────────┤\n│ fleet-stack │ working │ 4821 │ gmac.local │ /Users/george/repos/fle… │  12 │  80 │ 2h  │ holding fleet list unti… │ mcp-cli-starter-template │ feat/cli-kit-table-col… │ ag-in-fleet-stack │ idle    │\n├─────────────┼─────────┼──────┼────────────┼──────────────────────────┼─────┼─────┼─────┼──────────────────────────┼──────────────────────────┼─────────────────────────┼───────────────────┼─────────┤\n│ recall      │ idle    │   91 │ gmac.local │ /Users/george/repos/rec… │   3 │  40 │ 5m  │ reading the ledger       │ recall                   │ main                    │ ag-in-recall      │ working │\n└─────────────┴─────────┴──────┴────────────┴──────────────────────────┴─────┴─────┴─────┴──────────────────────────┴──────────────────────────┴─────────────────────────┴───────────────────┴─────────┘\n";
  it("grid at 200", () => {
    const out = table("grid", 200);
    expect(out).toBe(grid200);
    for (const line of out.trimEnd().split("\n")) {
      if (line.startsWith("hidden:")) expect(line.length).toBeLessThanOrEqual(200);
      else expect(line.length).toBe(200);
    }
  });
  const plain80 =
    "name         state    task             branch           inbox            status\nfleet-stack  working  holding fleet …  feat/cli-kit-t…  ag-in-fleet-st…  idle\nrecall       idle     reading the le…  main             ag-in-recall     working\nhidden: pid, host, cwd, cpu, mem, age, repo (widen the window to see them)\n";
  it("plain at 80", () => {
    const out = table("plain", 80);
    expect(out).toBe(plain80);
  });
  const plain120 =
    "name         state    cwd             cpu  mem  age  task           repo           branch         inbox          status\nfleet-stack  working  /Users/george…   12   80  2h   holding flee…  mcp-cli-star…  feat/cli-kit…  ag-in-fleet-…  idle\nrecall       idle     /Users/george…    3   40  5m   reading the …  recall         main           ag-in-recall   working\nhidden: pid, host (widen the window to see them)\n";
  it("plain at 120", () => {
    const out = table("plain", 120);
    expect(out).toBe(plain120);
  });
  const plain200 =
    "name         state     pid  host        cwd                              cpu  mem  age  task                            repo                      branch                      inbox              status\nfleet-stack  working  4821  gmac.local  /Users/george/repos/fleet-stack   12   80  2h   holding fleet list until the …  mcp-cli-starter-template  feat/cli-kit-table-columns  ag-in-fleet-stack  idle\nrecall       idle       91  gmac.local  /Users/george/repos/recall         3   40  5m   reading the ledger              recall                    main                        ag-in-recall       working\n";
  it("plain at 200", () => {
    const out = table("plain", 200);
    expect(out).toBe(plain200);
  });
});

/** The eight cells from the plain-style probe, in both styles. */
const WIDTH_CELLS = {
  "check mark + VS16": "✔️ ok",
  "warning emoji": "⚠️ slow",
  "combining accent": "Zoë ok",
  "joined emoji": "👩‍💻 dev",
  flag: "🇦🇺 au",
  "newline in cell": "one\ntwo",
  "ansi colour cut": `\u001b[31m${"x".repeat(40)}\u001b[39m`,
  cjk: "漢字 ok",
} as const;

describe("library width, both styles", () => {
  function ends(cell: string, style: "grid" | "plain"): string {
    return stripVTControlCharacters(
      render(
        [
          { a: cell, b: "END" },
          { a: "plain", b: "END" },
        ],
        {
          head: [{ label: "a" }, { label: "b", keep: true }],
          rows: (row: { a: string; b: string }) => [row.a, row.b],
          style,
        },
        undefined,
        false,
      ),
    );
  }

  for (const [name, cell] of Object.entries(WIDTH_CELLS)) {
    it(`${name} lines up in grid and in plain`, () => {
      for (const style of ["grid", "plain"] as const) {
        const widths = ends(cell, style)
          .split("\n")
          .filter((line) => line.includes("END"))
          .map((line) => stringWidth(line.slice(0, line.indexOf("END"))));
        expect(new Set(widths).size, `${style} ${widths.join(" vs ")}`).toBe(1);
      }
    });
  }

  it("keeps a red cell's colour when the column is cut", () => {
    for (const style of ["grid", "plain"] as const) {
      const out = render(
        [{ a: WIDTH_CELLS["ansi colour cut"], b: "END" }],
        {
          head: [{ label: "a" }, { label: "b", keep: true }],
          rows: (row: { a: string; b: string }) => [row.a, row.b],
          style,
        },
        24,
        true,
      );
      expect(out, style).toContain("\u001b[31m");
    }
  });
});
