// Proxy mode: reverse-proxy the target dev server (Vite/Next/Astro), injecting
// the overlay into HTML responses. Non-HTML responses stream through untouched.
// The HMR WebSocket upgrade is passed through so live reload keeps working.

import type { IncomingMessage, ServerResponse } from "node:http";
import { request as httpRequest } from "node:http";
import { connect as netConnect, type Socket } from "node:net";
import { URL } from "node:url";
import type { Duplex } from "node:stream";
import { injectOverlay, isHtml } from "./inject.js";

/** Headers we must drop/relax so the injected script can run and length stays correct. */
function cleanRequestHeaders(headers: IncomingMessage["headers"]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    if (lower === "accept-encoding") continue; // ask upstream for identity so we can rewrite
    out[key] = Array.isArray(value) ? value.join(", ") : value;
  }
  out["accept-encoding"] = "identity";
  return out;
}

export function proxyHttp(
  upstream: string,
  req: IncomingMessage,
  res: ServerResponse,
): void {
  const target = new URL(req.url ?? "/", upstream);
  const upstreamReq = httpRequest(
    {
      hostname: target.hostname,
      port: target.port,
      path: target.pathname + target.search,
      method: req.method,
      headers: { ...cleanRequestHeaders(req.headers), host: target.host },
    },
    (upstreamRes) => {
      const type = upstreamRes.headers["content-type"];
      const headers = { ...upstreamRes.headers };
      // Relax CSP so our injected inline/module script is allowed to run.
      delete headers["content-security-policy"];
      delete headers["content-security-policy-report-only"];
      // Keep redirects on the proxy: strip the upstream origin from Location.
      if (typeof headers.location === "string" && headers.location.startsWith(upstream)) {
        headers.location = headers.location.slice(upstream.length) || "/";
      }

      if (isHtml(type)) {
        // Buffer HTML so we can inject before serving.
        const chunks: Buffer[] = [];
        upstreamRes.on("data", (c) => chunks.push(c as Buffer));
        upstreamRes.on("end", () => {
          const html = injectOverlay(Buffer.concat(chunks).toString("utf8"));
          delete headers["content-length"];
          delete headers["content-encoding"];
          res.writeHead(upstreamRes.statusCode ?? 200, headers);
          res.end(html);
        });
        return;
      }

      res.writeHead(upstreamRes.statusCode ?? 200, headers);
      upstreamRes.pipe(res);
    },
  );

  upstreamReq.on("error", (err) => {
    res.writeHead(502, { "Content-Type": "text/plain" });
    res.end(`Redline: cannot reach ${upstream}\n${err.message}`);
  });

  req.pipe(upstreamReq);
}

/** Pass a WebSocket upgrade (e.g. Vite HMR) straight through to the upstream. */
export function proxyUpgrade(
  upstream: string,
  req: IncomingMessage,
  clientSocket: Duplex,
  head: Buffer,
): void {
  const target = new URL(upstream);
  const upstreamSocket: Socket = netConnect(
    Number(target.port) || 80,
    target.hostname,
    () => {
      const headerLines = [
        `GET ${req.url} HTTP/1.1`,
        ...Object.entries(req.headers).map(
          ([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`,
        ),
        "\r\n",
      ].join("\r\n");
      upstreamSocket.write(headerLines);
      if (head && head.length) upstreamSocket.write(head);
      upstreamSocket.pipe(clientSocket);
      clientSocket.pipe(upstreamSocket);
    },
  );
  upstreamSocket.on("error", () => clientSocket.destroy());
  clientSocket.on("error", () => upstreamSocket.destroy());
}
