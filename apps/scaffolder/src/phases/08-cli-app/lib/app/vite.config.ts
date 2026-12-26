import { builtinModules, createRequire } from "node:module";
import { resolve } from "node:path";
import { buildDefines } from "@george43g/build-config";
import banner from "rollup-plugin-banner2";
import { defineConfig } from "vite";

const require = createRequire(import.meta.url);
const { version } = require("./package.json") as { version: string };

/** One entry, one bin: src/cli.ts → dist/cli.js. Dependencies stay imports. */
export default defineConfig({
  // `define` only reaches modules Vite bundles, so the build stamp has to be
  // set here; src/meta.ts reads it.
  define: buildDefines(version),
  build: {
    target: "node24",
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    sourcemap: true,
    lib: {
      entry: { cli: resolve(__dirname, "src/cli.ts") },
      formats: ["es"],
    },
    rollupOptions: {
      external: [
        ...builtinModules,
        ...builtinModules.map((m) => `node:${m}`),
        /^@george43g\//,
        "commander",
        "zod",
      ],
      output: { entryFileNames: "[name].js", chunkFileNames: "[name]-[hash].js" },
      plugins: [banner((chunk) => (chunk.name === "cli" ? "#!/usr/bin/env node\n" : undefined))],
    },
  },
});
