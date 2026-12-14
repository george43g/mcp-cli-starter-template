/**
 * What a client draws for this server: its name, description, website and icon.
 *
 * The picture is a letter on a colour, both taken from the bin name, so two
 * builds of the same name match and a scaffolded app gets its own. Replace
 * `APP_ICON` with your own `https:` or `data:` picture; that is the one line.
 */

import { APP_DESCRIPTION, APP_WEBSITE, CLI_NAME } from "./meta.js";

/**
 * Names `mcp-scaffold` accepts. Each of them is a legal URI scheme: a letter,
 * then letters, digits and hyphens. RFC 3986 allows `+` and `.` as well; the
 * scaffolder does not.
 */
const TOOL_NAME = /^[a-z][a-z0-9-]*$/;

const PALETTE = [
  "#1d4e89",
  "#0f6e56",
  "#8a3e0b",
  "#6b2d5b",
  "#1f4b3a",
  "#3d348b",
  "#7a2e2e",
  "#0e4d5c",
  "#4a3f1e",
  "#2c3e6b",
  "#5c3d2e",
  "#1e5631",
] as const;

export function resourceScheme(name: string): string {
  if (!TOOL_NAME.test(name)) {
    throw new Error(`resource scheme: "${name}" is not a tool name the scaffolder accepts`);
  }
  return name;
}

/** The app's resource scheme. `example-repo://server/health`. */
export const RESOURCE_SCHEME = resourceScheme(CLI_NAME);

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function colourOf(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length] ?? PALETTE[0];
}

/** A small SVG `data:` picture: the name's first letter, on a colour from the name. */
export function monogramIcon(name: string): string {
  const scheme = resourceScheme(name);
  const letter = escapeXml((scheme[0] ?? "a").toUpperCase());
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="12" fill="${colourOf(scheme)}"/>` +
    `<text x="32" y="42" text-anchor="middle" font-family="sans-serif" font-size="32" fill="#ffffff">${letter}</text>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Replace this one line to use your own picture. */
export const APP_ICON = monogramIcon(CLI_NAME);

export function serverIdentity(): {
  title: string;
  description?: string;
  websiteUrl?: string;
  icons: { src: string; mimeType: "image/svg+xml" }[];
} {
  const description = APP_DESCRIPTION.trim();
  return {
    title: CLI_NAME,
    ...(description !== "" ? { description } : {}),
    ...(APP_WEBSITE !== undefined ? { websiteUrl: APP_WEBSITE } : {}),
    icons: [{ src: APP_ICON, mimeType: "image/svg+xml" }],
  };
}
