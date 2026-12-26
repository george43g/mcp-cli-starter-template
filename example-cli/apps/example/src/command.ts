import type { z } from "zod";

/**
 * One command, one file: what it accepts, what it does, how it reads as text.
 *
 * Nothing here knows about commander, stdout or exit codes. `run` returns data,
 * so a server added later can wrap the same object and nothing is rewritten.
 */
export interface AppCommand<Input extends z.ZodType, Data> {
  readonly name: string;
  readonly summary: string;
  readonly input: Input;
  run(input: z.output<Input>, context: { signal: AbortSignal }): Promise<Data>;
  /** The default output. Keep it short: an agent pays for every character. */
  text(data: Data): string;
  /** True when the command ran but its answer is a failure (exit code 1). */
  failed?(data: Data): boolean;
}

/** Keeps the input and data types inferred at each definition. */
export function defineCommand<Input extends z.ZodType, Data>(
  command: AppCommand<Input, Data>,
): AppCommand<Input, Data> {
  return command;
}
