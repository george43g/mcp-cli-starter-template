/** Demo command: echo a string. Copy this file to start a new one. */

import { z } from "zod";
import { defineCommand } from "../command.js";

export const noop = defineCommand({
  name: "noop",
  summary: "Demo: echo a string",
  input: z.object({
    input: z.string().min(1).describe("Text to echo"),
    upper: z.boolean().default(false).describe("Return it upper-cased"),
  }),
  async run({ input, upper }) {
    return { output: upper ? input.toUpperCase() : input };
  },
  text: (data) => data.output,
});
