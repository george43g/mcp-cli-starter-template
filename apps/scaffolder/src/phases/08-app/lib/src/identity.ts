/**
 * What a client draws for this server: its name, description, website and icon.
 *
 * The picture is a letter on a colour, both taken from the bin name, so two
 * builds of the same name match and a scaffolded app gets its own. Replace
 * `APP_ICON` with your own `https:` or `data:` picture; that is the one line.
 */

import { APP_DESCRIPTION, APP_WEBSITE, CLI_NAME } from "./meta.js";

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

/**
 * A legal URI scheme from the bin name: a letter, then letters, digits and
 * `+ . -`. Every name `mcp-scaffold` accepts passes unchanged. A bin renamed by
 * hand may not be legal (`my_tool`), and that must not stop the app starting.
 */
export function resourceScheme(name: string): string {
  const legal = name.toLowerCase().replace(/[^a-z0-9+.-]/g, "-");
  return /^[a-z]/.test(legal) ? legal : `app-${legal}`;
}

/** The app's resource scheme. `example-repo://server/health`. */
export const RESOURCE_SCHEME = resourceScheme(CLI_NAME);

function colourOf(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length] ?? PALETTE[0];
}

/** A small SVG `data:` picture: the name's first letter, on a colour from the name. */
export function monogramIcon(name: string): string {
  // The scheme's first character is always a-z, so nothing here needs escaping.
  const scheme = resourceScheme(name);
  const letter = scheme.charAt(0).toUpperCase();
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
