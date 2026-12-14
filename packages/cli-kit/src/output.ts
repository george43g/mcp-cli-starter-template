/**
 * Output mode switch.
 *
 * Every CLI subcommand should produce *either* a human-readable form
 * (tables, colors, multi-line) or a machine-readable JSON blob. Precedence,
 * highest first — explicit requests always outrank inferred ones:
 *   1. `json: true` (explicit machine request, e.g. `--json`)
 *   2. `human: true` (explicit human request, e.g. `--human` / `--no-json`)
 *   3. `FORCE_HUMAN` set to anything but "0"/"false"/"" (explicit, env)
 *   4. stdout is not a TTY (inferred — being piped)
 *   5. `CI=true` (inferred — automation)
 *
 * The default is human form when stdout is a TTY, JSON otherwise.
 *
 * Levels 2 and 3 exist because the inferred signals had no inverse: the moment
 * stdout was not a terminal, the human view became unreachable, so
 * `mytool list | less` was impossible and testing a renderer meant running the
 * CLI under a pty. Reported by a downstream consumer with exactly that
 * workaround in place.
 */

import { stripVTControlCharacters } from "node:util";
import Table from "cli-table3";
import { color } from "./color.js";
import { colorEnabled, isCI, isStdoutTTY } from "./tty.js";

export type OutputMode = "human" | "json";

export interface OutputFlags {
  json?: boolean;
  /**
   * Force human output even when piped or under CI. Bind to `--human` (or a
   * `--no-json` negation). Ignored when `json` is also true: two contradictory
   * explicit requests resolve to the machine-readable one, which is the safer
   * result for something that is probably a pipeline.
   */
  human?: boolean;
  noColor?: boolean;
  quiet?: boolean;
}

/** Env opt-in for the human view, for tools that have not bound a flag. */
function forceHumanEnv(): boolean {
  const raw = process.env.FORCE_HUMAN;
  if (raw === undefined) return false;
  const v = raw.trim().toLowerCase();
  return v !== "" && v !== "0" && v !== "false";
}

export function resolveOutputMode(flags: OutputFlags = {}): OutputMode {
  if (flags.json) return "json";
  if (flags.human || forceHumanEnv()) return "human";
  if (!isStdoutTTY() || isCI()) return "json";
  return "human";
}

/** One column. A plain string in `head` is a column with only a label. */
export interface TableColumn {
  label: string;
  /** Hidden first. A lower number goes before a higher one. Omit, and the column stays. */
  priority?: number;
  /** Stays, and is narrowed only after every other column is at its minimum. */
  keep?: boolean;
  /** Right-align the header and the cells. For numbers. */
  align?: "right";
}

export interface TableSpec<T> {
  head: Array<string | TableColumn>;
  rows: (item: T) => Array<string | number>;
  /** `grid` draws borders. `plain` separates columns with two spaces. */
  style?: "grid" | "plain";
}

/** Narrowest grid column: one character and cli-table3's two padding spaces. */
const MIN_COLUMN = 3;
/** Don't cut a column below this until every droppable column is gone. */
const READABLE = 12;

interface Column {
  label: string;
  priority?: number;
  keep: boolean;
  align: "left" | "right";
  /** A string head. Those tables keep the original widest-first cut. */
  plain: boolean;
  index: number;
  natural: number;
}

function normalizeHead(head: Array<string | TableColumn>): Column[] {
  return head.map((entry, index) => {
    if (typeof entry === "string") {
      return { label: entry, keep: false, align: "left", plain: true, index, natural: 0 };
    }
    return {
      label: entry.label,
      ...(entry.priority !== undefined ? { priority: entry.priority } : {}),
      keep: entry.keep === true,
      align: entry.align === "right" ? "right" : "left",
      plain: false,
      index,
      natural: 0,
    };
  });
}

/**
 * Column widths that fit `available`, taking space only from the widest
 * columns. Narrow ones (a name, a state) keep their full text.
 * Plain-string heads still use this: stopping at the readable floor would
 * move the cut onto a different column and change the bytes.
 */
function shrinkColumns(natural: number[], available: number): number[] {
  const widths = [...natural];
  let excess = widths.reduce((sum, width) => sum + width, 0) - available;
  while (excess > 0) {
    const widest = Math.max(...widths);
    if (widest <= MIN_COLUMN) break;
    widths[widths.lastIndexOf(widest)] = widest - 1;
    excess--;
  }
  return widths;
}

function gridStyle(): { head: string[]; border?: string[] } {
  // cli-table3 paints the head cyan and the rules grey unless told not to.
  return colorEnabled() ? { head: ["cyan"] } : { head: [], border: [] };
}

function renderGrid(
  head: string[],
  rows: string[][],
  colWidths?: number[],
  aligns?: Array<"left" | "right">,
): string {
  const table = new Table({
    head,
    style: gridStyle(),
    ...(colWidths ? { colWidths } : {}),
    ...(aligns?.some((align) => align === "right") ? { colAligns: aligns } : {}),
  });
  for (const row of rows) table.push(row);
  return table.toString();
}

function borderWidths(text: string): number[] {
  const border = stripVTControlCharacters(text.slice(0, text.indexOf("\n")));
  return border
    .slice(1, -1)
    .split("┬")
    .map((segment) => segment.length);
}

function wide(codePoint: number): boolean {
  return (
    (codePoint >= 0x1100 && codePoint <= 0x115f) ||
    (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
    (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
    (codePoint >= 0xff00 && codePoint <= 0xff60) ||
    (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
    (codePoint >= 0x1f300 && codePoint <= 0x1f9ff) ||
    (codePoint >= 0x20000 && codePoint <= 0x3fffd)
  );
}

function displayWidth(text: string): number {
  let width = 0;
  for (const char of stripVTControlCharacters(text)) {
    width += wide(char.codePointAt(0) ?? 0) ? 2 : 1;
  }
  return width;
}

/** Cut to `width` display columns. A string that already fits keeps its colour codes. */
function cutToWidth(text: string, width: number): string {
  if (width <= 0) return "";
  if (displayWidth(text) <= width) return text;
  if (width === 1) return "…";
  const plain = stripVTControlCharacters(text);
  let out = "";
  let used = 0;
  for (const char of plain) {
    const size = wide(char.codePointAt(0) ?? 0) ? 2 : 1;
    if (used + size > width - 1) break;
    out += char;
    used += size;
  }
  return `${out}…`;
}

function shrinkTo(
  columns: Column[],
  available: number,
  limitOf: (column: Column) => number,
): number[] {
  const widths = columns.map((column) => column.natural);
  let excess = widths.reduce((sum, width) => sum + width, 0) - available;
  while (excess > 0) {
    const othersAbove = columns.some(
      (column, index) => !column.keep && widths[index]! > limitOf(column),
    );
    let best = -1;
    for (let index = 0; index < columns.length; index++) {
      const column = columns[index];
      if (!column || widths[index]! <= limitOf(column)) continue;
      if (column.keep && othersAbove) continue;
      if (best === -1 || widths[index]! >= widths[best]!) best = index;
    }
    if (best === -1) break;
    widths[best]!--;
    excess--;
  }
  return widths;
}

function lowestPriority(columns: Column[]): Column | undefined {
  if (columns.length <= 1) return undefined;
  let victim: Column | undefined;
  for (const column of columns) {
    if (column.priority === undefined || column.keep) continue;
    if (
      !victim ||
      column.priority < victim.priority! ||
      (column.priority === victim.priority && column.index < victim.index)
    ) {
      victim = column;
    }
  }
  return victim;
}

function fitColumns(
  columns: Column[],
  availableFor: (count: number) => number,
  minimum: number,
): {
  shown: Column[];
  widths: number[];
  dropped: Column[];
} {
  let shown = columns.slice();
  const dropped: Column[] = [];
  while (true) {
    const available = availableFor(shown.length);
    const floored = shrinkTo(shown, available, (column) => Math.min(column.natural, READABLE));
    const fitted = floored.reduce((sum, width) => sum + width, 0) <= available;
    if (fitted) return { shown, widths: floored, dropped };
    const victim = lowestPriority(shown);
    if (!victim) {
      return { shown, widths: shrinkTo(shown, available, () => minimum), dropped };
    }
    dropped.push(victim);
    shown = shown.filter((column) => column !== victim);
  }
}

function hiddenLine(dropped: Column[], width: number): string {
  const names = dropped
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((column) => column.label);
  return cutToWidth(`hidden: ${names.join(", ")} (widen the window to see them)`, width);
}

function renderPlain(
  head: string[],
  rows: string[][],
  widths: number[],
  aligns: Array<"left" | "right">,
): string {
  const paint = (cells: string[], header: boolean): string => {
    const parts = cells.map((cell, index) => {
      const width = widths[index] ?? 0;
      const align = aligns[index] ?? "left";
      let text = cutToWidth(cell, width);
      const pad = Math.max(0, width - displayWidth(text));
      text = align === "right" ? `${" ".repeat(pad)}${text}` : `${text}${" ".repeat(pad)}`;
      if (index === cells.length - 1 && align !== "right") text = text.trimEnd();
      if (header && colorEnabled()) text = color.cyan(text);
      return text;
    });
    return parts.join("  ");
  };
  return [paint(head, true), ...rows.map((row) => paint(row, false))].join("\n");
}

/**
 * Print a table. On a terminal narrower than the table, the widest columns are
 * cut with "…" so each row keeps its line instead of wrapping. A column with
 * a `priority` is hidden, lowest number first, once cutting would pass the
 * readable floor. Piped output is never cut: whatever reads it has no width
 * to fit.
 */
export function printTable<T>(items: T[], spec: TableSpec<T>): void {
  if (items.length === 0) {
    process.stdout.write("(no results)\n");
    return;
  }
  const columns = normalizeHead(spec.head);
  const rows = items.map((item) => spec.rows(item).map((cell) => String(cell)));
  const labels = columns.map((column) => column.label);
  const aligns = columns.map((column) => column.align);
  const style = spec.style ?? "grid";
  const term = isStdoutTTY() ? process.stdout.columns : undefined;

  // String heads on the grid are the original renderer, byte for byte.
  if (style === "grid" && columns.every((column) => column.plain)) {
    let text = renderGrid(labels, rows);
    if (term) {
      const natural = borderWidths(text);
      if (natural.reduce((sum, width) => sum + width, 0) + natural.length + 1 > term) {
        text = renderGrid(labels, rows, shrinkColumns(natural, term - natural.length - 1));
      }
    }
    process.stdout.write(`${text}\n`);
    return;
  }

  if (!term) {
    const text =
      style === "grid"
        ? renderGrid(labels, rows, undefined, aligns)
        : renderPlain(
            labels,
            rows,
            labels.map((label, index) =>
              Math.max(displayWidth(label), ...rows.map((row) => displayWidth(row[index] ?? ""))),
            ),
            aligns,
          );
    process.stdout.write(`${text}\n`);
    return;
  }

  const measured = columns.map((column, index) => {
    const natural =
      style === "grid"
        ? 0
        : Math.max(
            displayWidth(column.label),
            ...rows.map((row) => displayWidth(row[index] ?? "")),
          );
    return { ...column, natural };
  });
  if (style === "grid") {
    const widths = borderWidths(renderGrid(labels, rows));
    for (const [index, width] of widths.entries()) {
      const column = measured[index];
      if (column) column.natural = width;
    }
  }

  const fitted = fitColumns(
    measured,
    style === "grid" ? (count) => term - count - 1 : (count) => term - 2 * (count - 1),
    style === "grid" ? MIN_COLUMN : 1,
  );
  const shownLabels = fitted.shown.map((column) => column.label);
  const shownAligns = fitted.shown.map((column) => column.align);
  const shownRows = rows.map((row) => fitted.shown.map((column) => row[column.index] ?? ""));
  const unchanged = fitted.widths.every((width, index) => width === fitted.shown[index]?.natural);
  const text =
    style === "grid"
      ? renderGrid(shownLabels, shownRows, unchanged ? undefined : fitted.widths, shownAligns)
      : renderPlain(shownLabels, shownRows, fitted.widths, shownAligns);
  const hidden = fitted.dropped.length > 0 ? hiddenLine(fitted.dropped, term) : "";
  process.stdout.write(hidden ? `${text}\n${hidden}\n` : `${text}\n`);
}

export function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

/**
 * Print either a JSON blob or a human-rendered table based on resolved mode.
 * The most common use case for CLI subcommands.
 */
export function printAuto<T>(items: T[], spec: TableSpec<T>, flags?: OutputFlags): void {
  if (resolveOutputMode(flags) === "json") {
    printJson(items);
  } else {
    printTable(items, spec);
  }
}
