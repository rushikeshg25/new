// Backup/undo that wraps every fix, whichever backend applied it. Before a fix we
// snapshot the project's source files; `undo` restores the most recent snapshot.
// No git dependency — heavy/build dirs are skipped so the copy stays cheap.

import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const IGNORED = new Set([
  "node_modules",
  ".git",
  ".redline",
  "dist",
  "build",
  ".next",
  ".astro",
  ".cache",
  "coverage",
  ".turbo",
  ".vercel",
]);

const MAX_FILE_BYTES = 2 * 1024 * 1024; // don't snapshot large binaries

function backupsDir(sourceRoot: string): string {
  return join(sourceRoot, ".redline", "backups");
}

/** Walk the source tree, yielding relative paths of snapshot-worthy files. */
async function walk(root: string, dir: string, acc: string[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED.has(entry.name)) continue;
      await walk(root, join(dir, entry.name), acc);
    } else if (entry.isFile()) {
      const full = join(dir, entry.name);
      const info = await stat(full);
      if (info.size <= MAX_FILE_BYTES) acc.push(relative(root, full));
    }
  }
}

/** Snapshot the source tree; returns the snapshot id (timestamp). */
export async function snapshot(sourceRoot: string): Promise<string> {
  const id = new Date().toISOString().replace(/[:.]/g, "-");
  const dest = join(backupsDir(sourceRoot), id);
  const files: string[] = [];
  await walk(sourceRoot, sourceRoot, files);

  await mkdir(dest, { recursive: true });
  for (const rel of files) {
    const to = join(dest, rel);
    await mkdir(join(to, ".."), { recursive: true });
    await cp(join(sourceRoot, rel), to);
  }
  await writeFile(join(dest, "manifest.json"), JSON.stringify({ id, files }, null, 2));
  return id;
}

/** Restore the most recent snapshot: revert changed files and remove files the fix added. */
export async function undoLast(sourceRoot: string): Promise<{ restored: number } | null> {
  const dir = backupsDir(sourceRoot);
  if (!existsSync(dir)) return null;
  const ids = (await readdir(dir)).sort();
  const latest = ids[ids.length - 1];
  if (!latest) return null;

  const snapDir = join(dir, latest);
  const manifest = JSON.parse(await readFile(join(snapDir, "manifest.json"), "utf8")) as {
    files: string[];
  };
  const snapshotted = new Set(manifest.files.map((f) => f.split(/[/\\]/).join(sep)));

  // Restore every snapshotted file to its pre-fix content.
  for (const rel of snapshotted) {
    await mkdir(join(sourceRoot, rel, ".."), { recursive: true });
    await cp(join(snapDir, rel), join(sourceRoot, rel));
  }

  // Remove files the fix newly created (present now, absent from the snapshot).
  const current: string[] = [];
  await walk(sourceRoot, sourceRoot, current);
  for (const rel of current) {
    if (!snapshotted.has(rel)) await rm(join(sourceRoot, rel));
  }

  await rm(snapDir, { recursive: true, force: true });
  return { restored: snapshotted.size };
}
