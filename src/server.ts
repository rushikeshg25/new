// The Redline HTTP server: serves the overlay assets, handles fix/undo, and
// otherwise serves the target site (static files or a reverse proxy).

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { Duplex } from "node:stream";
import type { Backend, FixRequest, RedlineConfig } from "./types.js";
import { serveStatic } from "./static.js";
import { proxyHttp, proxyUpgrade } from "./proxy.js";
import { runFix } from "./fixer/index.js";
import { undoLast } from "./snapshot.js";

const OVERLAY_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "overlay");

export function startServer(config: RedlineConfig, backend: Backend): Promise<Server> {
  const server = createServer((req, res) => handle(req, res, config, backend));

  // Proxy HMR/WebSocket upgrades straight through to the upstream dev server.
  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (config.mode === "proxy" && config.upstream) {
      proxyUpgrade(config.upstream, req, socket, head);
    } else {
      socket.destroy();
    }
  });

  return new Promise((resolve) => {
    server.listen(config.port, () => resolve(server));
  });
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  config: RedlineConfig,
  backend: Backend,
): Promise<void> {
  const url = req.url ?? "/";

  if (url.startsWith("/__redline/")) {
    return handleRedline(req, res, url, config, backend);
  }

  if (config.mode === "static" && config.staticRoot) {
    return serveStatic(config.staticRoot, url, res);
  }
  if (config.mode === "proxy" && config.upstream) {
    return proxyHttp(config.upstream, req, res);
  }
  res.writeHead(500).end("Redline: no target configured");
}

async function handleRedline(
  req: IncomingMessage,
  res: ServerResponse,
  url: string,
  config: RedlineConfig,
  backend: Backend,
): Promise<void> {
  const path = url.split("?")[0] ?? "";

  if (path === "/__redline/overlay.js" || path === "/__redline/overlay.css") {
    return serveOverlayAsset(path.endsWith(".js") ? "overlay.js" : "overlay.css", res);
  }

  if (path === "/__redline/config" && req.method === "GET") {
    return json(res, 200, { backend, mode: config.mode });
  }

  if (path === "/__redline/fix" && req.method === "POST") {
    const body = await readBody(req);
    let fixReq: FixRequest;
    try {
      fixReq = JSON.parse(body) as FixRequest;
    } catch {
      return json(res, 400, { ok: false, error: "Bad request body." });
    }
    const result = await runFix(fixReq, config.sourceRoot, backend);
    return json(res, result.ok ? 200 : 500, result);
  }

  if (path === "/__redline/undo" && req.method === "POST") {
    const restored = await undoLast(config.sourceRoot);
    if (!restored) return json(res, 404, { ok: false, error: "Nothing to undo." });
    return json(res, 200, { ok: true, restored: restored.restored });
  }

  res.writeHead(404).end("Not found");
}

async function serveOverlayAsset(name: string, res: ServerResponse): Promise<void> {
  try {
    const contents = await readFile(join(OVERLAY_DIR, name), "utf8");
    const type = name.endsWith(".js") ? "text/javascript" : "text/css";
    res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
    res.end(contents);
  } catch {
    res.writeHead(404).end("overlay asset missing");
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c as Buffer));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}
