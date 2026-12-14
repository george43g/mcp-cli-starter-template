/**
 * Demo MCP Resources provider.
 *
 * Listed addresses are `<tool>://<group>/<item>`, so a browser can draw
 * folders from the path. The scheme is the bin name.
 *
 *   - `example-repo://server/health`     → snapshotHealth() JSON
 *   - `example-repo://logs/recent/{n}`   → last N NDJSON log entries (dev-gated)
 *
 * `health://` and `logs://recent/<n>` still read, and are not listed.
 * `skill://` is for skills only.
 *
 * To disable Resources entirely (e.g. for compliance): set the env var
 * MCP_DISABLE_RESOURCES=1 — index.ts checks this before wiring handlers.
 */

import type { ResourcesProvider } from "@george43g/mcp-kit";
import { getLogs, snapshotHealth } from "@george43g/robustness";
import { getCounters } from "../counters.js";
import { RESOURCE_SCHEME } from "../identity.js";

export const HEALTH_URI = `${RESOURCE_SCHEME}://server/health`;
const HEALTH_LEGACY = "health://";
export const LOGS_TEMPLATE = `${RESOURCE_SCHEME}://logs/recent/{n}`;
const LOGS_PREFIX = `${RESOURCE_SCHEME}://logs/recent/`;
const LOGS_LEGACY_PREFIX = "logs://recent/";

function devModeEnabled(): boolean {
  return process.env.MCP_DEV === "1" || process.env.NODE_ENV === "development";
}

export function makeResourcesProvider(): ResourcesProvider {
  return {
    list: () => [
      {
        uri: HEALTH_URI,
        name: "health",
        title: "Health",
        description:
          "JSON object: status, issues, uptime, RSS, heap, event-loop lag, and watchdog status.",
        mimeType: "application/json",
      },
    ],
    listTemplates: () =>
      devModeEnabled()
        ? [
            {
              uriTemplate: LOGS_TEMPLATE,
              name: "recent-logs",
              title: "Recent logs",
              description:
                "Last N NDJSON log entries from the in-memory ring buffer. Dev-only (gated by MCP_DEV=1). Fill in {n}, from 1 to 500.",
              mimeType: "application/x-ndjson",
            },
          ]
        : [],
    read: (uri) => {
      if (uri === HEALTH_URI || uri === HEALTH_LEGACY) {
        return {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(snapshotHealth(getCounters()), null, 2),
        };
      }
      const logs = uri.startsWith(LOGS_PREFIX)
        ? uri.slice(LOGS_PREFIX.length)
        : uri.startsWith(LOGS_LEGACY_PREFIX)
          ? uri.slice(LOGS_LEGACY_PREFIX.length)
          : undefined;
      if (logs !== undefined) {
        if (!devModeEnabled()) {
          throw new Error("log resources are dev-only — set MCP_DEV=1 to enable");
        }
        const n = Number.parseInt(logs, 10);
        if (!Number.isFinite(n) || n <= 0 || n > 500 || String(n) !== logs) {
          throw new Error(
            `expected ${LOGS_PREFIX}<1..500> (or ${LOGS_LEGACY_PREFIX}<1..500>), got "${uri}"`,
          );
        }
        return {
          uri,
          mimeType: "application/x-ndjson",
          text: getLogs(n).join("\n"),
        };
      }
      throw new Error(`unknown resource URI "${uri}"`);
    },
  };
}
