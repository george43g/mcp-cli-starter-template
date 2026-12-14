import shared from "@george43g/vitest-config/vitest.shared";
import { defineConfig, mergeConfig } from "vitest/config";

export default mergeConfig(
  shared,
  defineConfig({
    test: {
      coverage: {
        // The spawned harness is not this process, so v8 cannot see it.
        // Keep the shared preset's exclusions and add the harness.
        exclude: ["src/**/*.test.{ts,tsx}", "src/**/*.d.ts", "src/**/*.fixture.ts"],
      },
    },
  }),
);
