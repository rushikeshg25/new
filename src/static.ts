// Static mode: serve files from the target folder and inject the overlay into
// HTML responses. Includes strict path-traversal protection.

import { createReadStream } from "node:fs";
import { stat, readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import type { ServerResponse } from "node:http";
import { injectOverlay } from "./inject.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8",
};

/** Resolve a URL path to an on-disk file inside root, or null if it escapes. */
function resolveInside(root: string, urlPath: string): string | null {
  const decoded = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  const rel = normalize(decoded).replace(/^(\.\.[/\\])+/, "");
  const full = join(root, rel);
  if (full !== root && !full.startsWith(root + sep)) return null;
  return full;
}

export async function serveStatic(
  root: string,
  urlPath: string,
  res: ServerResponse,
): Promise<void> {
  const resolved = resolveInside(root, urlPath);
  if (!resolved) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  let filePath = resolved;
  try {
    let info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = join(filePath, "index.html");
      info = await stat(filePath);
    }

    const ext = extname(filePath).toLowerCase();
    const type = MIME[ext] ?? "application/octet-stream";

    // HTML is read fully so we can inject; everything else streams.
    if (ext === ".html") {
      const html = injectOverlay(await readFile(filePath, "utf8"));
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
      res.end(html);
      return;
    }

    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
  }
}
