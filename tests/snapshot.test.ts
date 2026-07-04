import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { snapshot, undoLast } from "../src/snapshot.js";

test("undo reverts an edit and removes a fix-created file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rl-snap-"));
  await writeFile(join(dir, "index.html"), "<h1>original</h1>");
  await mkdir(join(dir, "src"));
  await writeFile(join(dir, "src", "app.css"), ".a{color:red}");

  await snapshot(dir);

  await writeFile(join(dir, "index.html"), "<h1>edited</h1>");
  await writeFile(join(dir, "new.css"), ".created{}");

  const result = await undoLast(dir);
  assert.ok(result);
  assert.equal(await readFile(join(dir, "index.html"), "utf8"), "<h1>original</h1>");
  assert.equal(await readFile(join(dir, "src", "app.css"), "utf8"), ".a{color:red}");
  assert.ok(!existsSync(join(dir, "new.css")));
});

test("undo returns null when there is nothing to undo", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rl-snap-empty-"));
  assert.equal(await undoLast(dir), null);
});

test("node_modules is skipped from the snapshot", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rl-snap-ign-"));
  await mkdir(join(dir, "node_modules"));
  await writeFile(join(dir, "node_modules", "big.js"), "x".repeat(10));
  await writeFile(join(dir, "keep.txt"), "keep");

  const id = await snapshot(dir);
  const manifest = JSON.parse(
    await readFile(join(dir, ".redline", "backups", id, "manifest.json"), "utf8"),
  );
  assert.ok(manifest.files.includes("keep.txt"));
  assert.ok(!manifest.files.some((f: string) => f.includes("node_modules")));

  await rm(dir, { recursive: true, force: true });
});
