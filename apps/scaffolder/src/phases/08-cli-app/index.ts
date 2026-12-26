import type { Phase } from "../../core/migration.js";
import M1CliApp from "./m1-cli-app.js";
import M2CliRepo from "./m2-cli-repo.js";
import M3RustCli from "./m3-rust-cli.js";

export const phase: Phase = {
  order: 8,
  id: "08-cli-app",
  title: "Port apps/example-cli/ (the default tool: a CLI and its skill, no server)",
  migrations: [new M1CliApp(), new M2CliRepo(), new M3RustCli()],
};
