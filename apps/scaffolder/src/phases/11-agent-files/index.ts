import type { Phase } from "../../core/migration.js";
import M1AgentFiles from "./m1-agent-files.js";
import M2AgentIdentity from "./m2-agent-identity.js";
import M3RoleHome from "./m3-role-home.js";

export const phase: Phase = {
  order: 11,
  id: "11-agent-files",
  title: "Port agent files (AGENTS.md + symlinks + .mcp.json + .cursor + skills)",
  migrations: [new M1AgentFiles(), new M2AgentIdentity(), new M3RoleHome()],
};
