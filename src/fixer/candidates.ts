// Gather the source files to hand the Claude backend: the anchor's own file, any
// stylesheet it referenced, a Tailwind config if present, and — when there's no
// anchor — a small grep over the tree for the element's classes/text.

import { readFile, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join, relative } from "node:path";
import type { SourceAnchor } from "../types.js";

export interface Candidate {
  path: string; // project-relative
  contents: string;
}

const IGNORED = new Set(["node_modules", ".git", ".redline", "dist", "build", ".next", ".astro"]);
const MAX_BYTES = 256 * 1024;
const MAX_CANDIDATES = 6;

export async function gatherCandidates(
  sourceRoot: string,
  anchor: SourceAnchor,
): Promise<Candidate[]> {
  const paths = new Set<string>();

  if (anchor.file) paths.add(anchor.file);
  for (const rule of anchor.matchedRules) {
    if (rule.href) {
      const local = hrefToDisk(sourceRoot, rule.href);
      if (local) paths.add(local);
    }
  }
  for (const cfg of ["tailwind.config.js", "tailwind.config.ts", "tailwind.config.cjs"]) {
    const full = join(sourceRoot, cfg);
    if (existsSync(full)) paths.add(full);
  }

  // No anchor file: grep the tree for a distinctive class or the tag+text.
  if (!anchor.file) {
    const needles = [...anchor.classes, anchor.tagName].filter(Boolean);
    for (const hit of await grep(sourceRoot, needles, MAX_CANDIDATES)) paths.add(hit);
  }

  const out: Candidate[] = [];
  for (const abs of paths) {
    if (out.length >= MAX_CANDIDATES) break;
    try {
      const info = await stat(abs);
      if (!info.isFile() || info.size > MAX_BYTES) continue;
      out.push({ path: relative(sourceRoot, abs), contents: await readFile(abs, "utf8") });
    } catch {
      /* skip unreadable */
    }
  }
  return out;
}

/** Map a stylesheet URL (/preview/style.css, http://host/src/app.css) to a disk path. */
function hrefToDisk(sourceRoot: string, href: string): string | null {
  try {
    const path = href.startsWith("http") ? new URL(href).pathname : href;
    const clean = path.replace(/^\/preview\//, "/").replace(/^\//, "").split("?")[0] ?? "";
    if (!clean || clean.startsWith("http")) return null;
    const full = join(sourceRoot, clean);
    return existsSync(full) ? full : null;
  } catch {
    return null;
  }
}

async function grep(root: string, needles: string[], limit: number): Promise<string[]> {
  if (needles.length === 0) return [];
  const hits: string[] = [];
  async function walk(dir: string): Promise<void> {
    if (hits.length >= limit) return;
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (hits.length >= limit) return;
      if (entry.isDirectory()) {
        if (!IGNORED.has(entry.name)) await walk(join(dir, entry.name));
      } else if (/\.(tsx?|jsx?|astro|vue|svelte|css|html)$/.test(entry.name)) {
        const full = join(dir, entry.name);
        try {
          const info = await stat(full);
          if (info.size > MAX_BYTES) continue;
          const text = await readFile(full, "utf8");
          if (needles.some((n) => text.includes(n))) hits.push(full);
        } catch {
          /* skip */
        }
      }
    }
  }
  await walk(root);
  return hits;
}

/** Used by the instruction: name the candidate files for a fallback locate. */
export function candidateList(candidates: Candidate[]): string {
  return candidates.map((c) => basename(c.path)).join(", ");
}
