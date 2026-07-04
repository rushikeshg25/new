// Apply Backend B's edits with validate-all-then-write semantics: every edit must
// match its file exactly once before anything is written. The whole-tree snapshot
// (see snapshot.ts) provides undo; this module only enforces atomic application.

import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Edit } from "../types.js";

export class ApplyError extends Error {}

interface Planned {
  absPath: string;
  next: string;
}

/**
 * Validate all edits against current file contents, then write them. Throws
 * ApplyError (before any write) if an old_string is missing or non-unique.
 * Returns the list of changed project-relative file paths.
 */
export async function applyEdits(sourceRoot: string, edits: Edit[]): Promise<string[]> {
  // Group edits per file so multiple edits to one file compose correctly.
  const byFile = new Map<string, Edit[]>();
  for (const edit of edits) {
    const list = byFile.get(edit.file) ?? [];
    list.push(edit);
    byFile.set(edit.file, list);
  }

  const planned: Planned[] = [];
  for (const [file, fileEdits] of byFile) {
    const absPath = join(sourceRoot, file);
    let contents: string;
    try {
      contents = await readFile(absPath, "utf8");
    } catch {
      throw new ApplyError(`Edit targets a file that doesn't exist: ${file}`);
    }
    for (const edit of fileEdits) {
      const count = occurrences(contents, edit.old_string);
      if (count === 0) {
        throw new ApplyError(`Couldn't find the text to change in ${file}. Try re-prompting.`);
      }
      if (count > 1) {
        throw new ApplyError(`The change in ${file} is ambiguous (${count} matches). Be more specific.`);
      }
      contents = contents.replace(edit.old_string, edit.new_string);
    }
    planned.push({ absPath, next: contents });
  }

  // All validated — write atomically (temp + rename) per file.
  for (const { absPath, next } of planned) {
    const tmp = `${absPath}.redline-tmp`;
    await writeFile(tmp, next);
    await rename(tmp, absPath);
  }
  return [...byFile.keys()];
}

function occurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    count++;
    idx = haystack.indexOf(needle, idx + needle.length);
  }
  return count;
}
