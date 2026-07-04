// Backend A: delegate the fix to cool-code (the user's own CLI agent). Redline is
// the eyes and pointing finger; cool-code is the hands that locate and edit code.
// Requires the `cool-code exec` headless subcommand (see the cool-code repo).

import { execFile } from "node:child_process";
import type { FixRequest, FixResult } from "../types.js";
import { buildInstruction } from "./instruction.js";

const EXEC_TIMEOUT_MS = 120_000;

export function coolCodeAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("cool-code", ["--version"], (err) => resolve(!err));
  });
}

export function runCoolCode(req: FixRequest, sourceRoot: string): Promise<FixResult> {
  const instruction = buildInstruction(req.prompt, req.anchor);

  return new Promise((resolve) => {
    execFile(
      "cool-code",
      ["exec", instruction, "--quiet", "--allow-dangerous", "--json"],
      { cwd: sourceRoot, timeout: EXEC_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          resolve({
            ok: false,
            backend: "coolcode",
            summary: "",
            changedFiles: [],
            searched: !req.anchor.file,
            error: `cool-code exec failed: ${stderr || err.message}`,
          });
          return;
        }
        resolve(parseCoolCodeOutput(stdout, !req.anchor.file));
      },
    );
  });
}

/** cool-code exec --json prints { summary, changedFiles }. Fall back to plain text. */
function parseCoolCodeOutput(stdout: string, searched: boolean): FixResult {
  const trimmed = stdout.trim();
  try {
    const json = JSON.parse(lastJsonBlock(trimmed)) as {
      summary?: string;
      changedFiles?: string[];
    };
    return {
      ok: true,
      backend: "coolcode",
      summary: json.summary ?? "Applied the change.",
      changedFiles: json.changedFiles ?? [],
      searched,
    };
  } catch {
    return {
      ok: true,
      backend: "coolcode",
      summary: trimmed.slice(0, 400) || "Applied the change.",
      changedFiles: [],
      searched,
    };
  }
}

/** Grab the last {...} block, in case cool-code prints logs before the JSON result. */
function lastJsonBlock(text: string): string {
  const end = text.lastIndexOf("}");
  const start = text.lastIndexOf("{", end);
  return start !== -1 && end !== -1 ? text.slice(start, end + 1) : text;
}
