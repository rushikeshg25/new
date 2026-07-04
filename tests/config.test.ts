import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArgs, ConfigError } from "../src/config.js";

test("a folder argument is static mode", () => {
  const cfg = parseArgs(["./samples/html"]);
  assert.equal(cfg.mode, "static");
  assert.ok(cfg.staticRoot?.endsWith("samples/html"));
  assert.equal(cfg.sourceRoot, cfg.staticRoot);
});

test("a URL argument is proxy mode with cwd as source root", () => {
  const cfg = parseArgs(["http://localhost:5173"]);
  assert.equal(cfg.mode, "proxy");
  assert.equal(cfg.upstream, "http://localhost:5173");
  assert.equal(cfg.sourceRoot, process.cwd());
});

test("proxy mode takes an explicit source dir", () => {
  const cfg = parseArgs(["http://localhost:5173", "./samples/vite-react"]);
  assert.ok(cfg.sourceRoot.endsWith("samples/vite-react"));
});

test("--port and --backend are parsed", () => {
  const cfg = parseArgs(["./samples/html", "--port", "9000", "--backend", "anthropic"]);
  assert.equal(cfg.port, 9000);
  assert.equal(cfg.backend, "anthropic");
});

test("a missing target throws ConfigError", () => {
  assert.throws(() => parseArgs([]), ConfigError);
});

test("a nonexistent folder throws ConfigError", () => {
  assert.throws(() => parseArgs(["./does-not-exist-xyz"]), ConfigError);
});

test("an unknown backend throws ConfigError", () => {
  assert.throws(() => parseArgs(["./samples/html", "--backend", "gpt"]), ConfigError);
});
