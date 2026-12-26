/**
 * example-cli: the single bin. This file only wires commands to commander; what
 * each one does is in src/commands/<name>.ts.
 */

// First: it names the log folder before anything can log. See src/log-brand.ts.
import "./log-brand.js";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  buildProgram,
  color,
  disableColors,
  printJson,
  resolveOutputMode,
} from "@george43g/cli-kit";
import { error as logError, perf, setStderrMirror } from "@george43g/robustness";
import type { Command } from "commander";
import { z } from "zod";
import type { AppCommand } from "./command.js";
import { doctor } from "./commands/doctor.js";
import { list } from "./commands/list.js";
import { noop } from "./commands/noop.js";
import { APP_DESCRIPTION, buildStamp, CLI_NAME } from "./meta.js";

interface GlobalOptions {
  json?: boolean;
  human?: boolean;
  verbose?: boolean;
  color?: boolean;
}

export function buildCli(signal: AbortSignal = new AbortController().signal): Command {
  const program = buildProgram({
    name: CLI_NAME,
    description: APP_DESCRIPTION,
    version: buildStamp(),
  }).option("--human", "Compact text (the default, piped or not); --json wins over it");

  program.hook("preAction", () => {
    const options = program.opts<GlobalOptions>();
    if (options.color === false) disableColors();
    if (options.verbose) setStderrMirror(true);
  });

  async function execute<Input extends z.ZodType, Data>(
    command: AppCommand<Input, Data>,
    raw: unknown,
  ): Promise<void> {
    const parsed = command.input.safeParse(raw);
    if (!parsed.success) throw new Error(z.prettifyError(parsed.error));
    const span = perf(`command.${command.name}`);
    const data = await command.run(parsed.data, { signal }).finally(() => span.end());
    const json = program.opts<GlobalOptions>().json === true;
    // `human: !json`, or cli-kit answers in JSON whenever stdout is not a
    // terminal, which for an agent is always.
    if (resolveOutputMode({ json, human: !json }) === "json") printJson(data);
    else process.stdout.write(`${command.text(data)}\n`);
    if (command.failed?.(data)) process.exitCode = 1;
  }

  program
    .command(doctor.name)
    .description(doctor.summary)
    .action(() => execute(doctor, {}));

  program
    .command(list.name)
    .description(list.summary)
    .argument("[dir]", "Folder to list (default: the current one)")
    .option("--limit <n>", "Most entries to show; 0 for all (default: 50)")
    .action((dir: string | undefined, options: { limit?: string }) =>
      execute(list, { dir, ...options }),
    );

  program
    .command(noop.name)
    .description(noop.summary)
    .requiredOption("--input <text>", "Text to echo")
    .option("--upper", "Return it upper-cased")
    .action((options: { input: string; upper?: boolean }) => execute(noop, options));

  return program;
}

async function main(): Promise<void> {
  const controller = new AbortController();
  // `once`: a second Ctrl-C falls through to Node's default and kills at once.
  process.once("SIGINT", () => controller.abort());
  process.once("SIGTERM", () => controller.abort());
  try {
    await buildCli(controller.signal).parseAsync(process.argv);
  } catch (error) {
    if (controller.signal.aborted) {
      process.exitCode = 130;
      return;
    }
    const message = error instanceof Error ? error.message : String(error);
    logError("command_failed", { message });
    process.stderr.write(`${color.red(message)}\n`);
    process.exitCode = 1;
  }
}

/** True for the executed file. realpath, because npm installs a bin as a symlink. */
function isMain(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isMain()) await main();
