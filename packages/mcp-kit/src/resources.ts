/**
 * MCP Resources — the second handler shape MCP clients can talk to.
 *
 * Tools run a verb ("call this function"). Resources expose addressable
 * read-only state ("read this URI"). Hosts can subscribe to resources or
 * browse them without re-invoking tools — useful for log streams, health
 * snapshots, document content, etc.
 *
 * This kit mirrors the spec's two request shapes:
 *
 *   - ListResourcesRequest / ListResourcesResult     (concrete URIs)
 *   - ListResourceTemplatesRequest / ...Result       (URI templates)
 *   - ReadResourceRequest / ReadResourceResult       (resolve a URI)
 *
 * Consumers wire the returned `{ onList, onListTemplates, onRead }` into
 * `server.setRequestHandler(...)`. Each callback handles its own error
 * shape per the SDK contract.
 *
 * INVARIANT: like the tools dispatcher, every read goes through a perf
 * span + structured error wrap. Never throw bare errors; the caller can
 * inspect `error.message` for the resource URI + hint.
 */

import { perf, warn } from "@george43g/robustness";
import { z } from "zod";
import { wrapToolError } from "./prompt-injection.js";

/**
 * A picture for a server or a resource. Apps that draw a logo load `https:`
 * and `data:` sources.
 */
export interface Icon {
  src: string;
  mimeType?: string;
  sizes?: string[];
  /** `light` or `dark`. Omit when the picture works on either. */
  theme?: "light" | "dark";
}

/** Extra context a client may use when drawing a resource. */
export interface ResourceAnnotations {
  audience?: Array<"user" | "assistant">;
  /** 0 to 1. Higher is more important. */
  priority?: number;
  /** ISO-8601 datetime with a timezone offset. */
  lastModified?: string;
}

/** A directly-addressable resource (URI is the full address). */
export interface ResourceListEntry {
  uri: string;
  name: string;
  title?: string;
  description?: string;
  mimeType?: string;
  icons?: Icon[];
  size?: number;
  annotations?: ResourceAnnotations;
}

/** A URI template (e.g. "logs://recent/{n}") clients fill in to read. */
export interface ResourceTemplate {
  uriTemplate: string;
  name: string;
  title?: string;
  description?: string;
  mimeType?: string;
  icons?: Icon[];
  annotations?: ResourceAnnotations;
}

/** Returned by the read callback when the URI is resolved. */
export interface ResourceContent {
  uri: string;
  mimeType: string;
  /** UTF-8 text body. Mutually exclusive with `blob`. */
  text?: string;
  /** base64-encoded binary body. Mutually exclusive with `text`. */
  blob?: string;
}

export interface ResourcesProvider {
  /** Concrete resources to expose; default: none. */
  list?(): Promise<ResourceListEntry[]> | ResourceListEntry[];
  /** URI templates to expose; default: none. */
  listTemplates?(): Promise<ResourceTemplate[]> | ResourceTemplate[];
  /**
   * Resolve a URI. Throw if unknown — the wrapper turns it into a
   * structured error the SDK propagates to the client.
   */
  read(uri: string): Promise<ResourceContent> | ResourceContent;
}

export interface BuildResourcesHandlerOptions {
  provider: ResourcesProvider;
  /** Optional engine label surfaced in perf spans. */
  engineLabel?: string;
}

export interface ResourceHandlers {
  /** Wire into `server.setRequestHandler(ListResourcesRequestSchema, ...)`. */
  onList(): Promise<{ resources: ResourceListEntry[] }>;
  /** Wire into `server.setRequestHandler(ListResourceTemplatesRequestSchema, ...)`. */
  onListTemplates(): Promise<{ resourceTemplates: ResourceTemplate[] }>;
  /** Wire into `server.setRequestHandler(ReadResourceRequestSchema, ...)`. */
  onRead(request: { params: { uri: string } }): Promise<{ contents: ResourceContent[] }>;
}

const isoDateTime = z.iso.datetime({ offset: true });

/**
 * Drop a `size`, `priority` or `lastModified` that the protocol refuses. A
 * client validates the list as one value, so a single bad date (a file time
 * printed the wrong way, say) would hide every resource.
 * A clean entry is returned as is.
 */
export function dropRefusedFields<T extends ResourceListEntry | ResourceTemplate>(entry: T): T {
  const size = "size" in entry ? entry.size : undefined;
  const { priority, lastModified } = entry.annotations ?? {};
  const badSize = size !== undefined && !Number.isFinite(size);
  const badPriority = priority !== undefined && !(priority >= 0 && priority <= 1);
  const badDate = lastModified !== undefined && !isoDateTime.safeParse(lastModified).success;
  if (!badSize && !badPriority && !badDate) return entry;

  warn("resource_field_dropped", {
    uri: "uri" in entry ? entry.uri : entry.uriTemplate,
    fields: [
      ...(badSize ? ["size"] : []),
      ...(badPriority ? ["annotations.priority"] : []),
      ...(badDate ? ["annotations.lastModified"] : []),
    ],
  });
  const clean: ResourceListEntry | ResourceTemplate = { ...entry };
  if (badSize && "size" in clean) delete clean.size;
  if (badPriority || badDate) {
    const annotations = { ...entry.annotations };
    if (badPriority) delete annotations.priority;
    if (badDate) delete annotations.lastModified;
    if (Object.keys(annotations).length > 0) clean.annotations = annotations;
    else delete clean.annotations;
  }
  return clean as T;
}

export function buildResourcesHandler(opts: BuildResourcesHandlerOptions): ResourceHandlers {
  const { provider, engineLabel = "ts" } = opts;

  async function onList() {
    const span = perf("resources.list");
    try {
      const resources = provider.list ? await provider.list() : [];
      return { resources: resources.map(dropRefusedFields) };
    } finally {
      span.end();
    }
  }

  async function onListTemplates() {
    const span = perf("resources.listTemplates");
    try {
      const resourceTemplates = provider.listTemplates ? await provider.listTemplates() : [];
      return { resourceTemplates: resourceTemplates.map(dropRefusedFields) };
    } finally {
      span.end();
    }
  }

  async function onRead(request: { params: { uri: string } }) {
    const uri = request.params.uri;
    const span = perf(`resources.read[${engineLabel}]`);
    try {
      const content = await provider.read(uri);
      return { contents: [content] };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // wrapToolError produces a structured shape with an actionable
      // hint — same pattern the tools dispatcher uses.
      throw new Error(wrapToolError(`resources/read`, msg, `Unknown resource URI: "${uri}"`));
    } finally {
      span.end();
    }
  }

  return { onList, onListTemplates, onRead };
}
