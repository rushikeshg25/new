import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import type { Server } from "node:http";
import { startServer } from "../src/server.js";

const PORT = 7099;
const base = `http://localhost:${PORT}`;
let server: Server;

before(async () => {
  server = await startServer(
    {
      mode: "static",
      port: PORT,
      backend: "anthropic",
      staticRoot: resolve("samples/html"),
      sourceRoot: resolve("samples/html"),
    },
    "anthropic",
  );
});

after(() => server.close());

test("injects the overlay into served HTML", async () => {
  const html = await (await fetch(`${base}/`)).text();
  assert.ok(html.includes("/__redline/overlay.js"));
  assert.ok(html.includes("/__redline/overlay.css"));
});

test("serves the overlay assets", async () => {
  const js = await fetch(`${base}/__redline/overlay.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get("content-type") ?? "", /javascript/);
});

test("exposes the active config", async () => {
  const cfg = await (await fetch(`${base}/__redline/config`)).json();
  assert.equal(cfg.backend, "anthropic");
  assert.equal(cfg.mode, "static");
});

test("passes non-HTML assets through untouched", async () => {
  const css = await fetch(`${base}/style.css`);
  assert.equal(css.status, 200);
  assert.ok(!(await css.text()).includes("__redline"));
});

test("blocks path traversal", async () => {
  const res = await fetch(`${base}/../../../etc/hosts`);
  assert.ok(res.status === 403 || res.status === 404);
});

test("undo with no snapshot returns not-ok", async () => {
  const res = await fetch(`${base}/__redline/undo`, { method: "POST" });
  const data = await res.json();
  assert.equal(data.ok, false);
});
