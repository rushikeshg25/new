// Routes a fix request to the configured backend and wraps it in a snapshot so
// every change is undoable, regardless of which backend applied it.

import type { Backend, FixRequest, FixResult } from "../types.js";
import { snapshot } from "../snapshot.js";
import { coolCodeAvailable, runCoolCode } from "./coolcode.js";
import { anthropicAvailable, runAnthropic } from "./anthropic.js";

/** Pick the backend to use, honoring the configured preference and availability. */
export async function resolveBackend(preferred: Backend): Promise<Backend> {
  if (preferred === "coolcode" && (await coolCodeAvailable())) return "coolcode";
  if (anthropicAvailable()) return "anthropic";
  // Fall back to cool-code even if the version check was flaky, if no API key.
  if (await coolCodeAvailable()) return "coolcode";
  return preferred;
}

export async function runFix(
  req: FixRequest,
  sourceRoot: string,
  backend: Backend,
): Promise<FixResult> {
  // Snapshot before touching anything, so undo works for either backend.
  await snapshot(sourceRoot);
  if (backend === "coolcode") return runCoolCode(req, sourceRoot);
  return runAnthropic(req, sourceRoot);
}
