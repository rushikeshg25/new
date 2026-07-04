import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { Backend, RedlineConfig } from "./types.js";

const DEFAULT_PORT = 7007;

function isUrl(arg: string): boolean {
  return /^https?:\/\//i.test(arg);
}

export class ConfigError extends Error {}

/**
 * Parse CLI args into a RedlineConfig.
 *
 *   redline <target> [sourceDir] [--port N] [--backend coolcode|anthropic]
 *
 * <target> is either a folder (static mode) or a dev-server URL (proxy mode).
 * In proxy mode [sourceDir] is where edits are applied (defaults to cwd).
 */
export function parseArgs(argv: string[]): RedlineConfig {
  const positional: string[] = [];
  let port = DEFAULT_PORT;
  let backend: Backend = "coolcode";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--port" || arg === "-p") {
      const value = argv[++i];
      if (!value || Number.isNaN(Number(value))) {
        throw new ConfigError(`--port needs a number, got "${value ?? ""}"`);
      }
      port = Number(value);
    } else if (arg.startsWith("--port=")) {
      port = Number(arg.slice("--port=".length));
    } else if (arg === "--backend") {
      backend = requireBackend(argv[++i]);
    } else if (arg.startsWith("--backend=")) {
      backend = requireBackend(arg.slice("--backend=".length));
    } else if (arg.startsWith("-")) {
      throw new ConfigError(`Unknown option "${arg}"`);
    } else {
      positional.push(arg);
    }
  }

  const target = positional[0];
  if (!target) {
    throw new ConfigError(
      "Point Redline at your site:\n" +
        "  redline ./my-site                       (static files)\n" +
        "  redline http://localhost:5173 ./         (dev server + source dir)",
    );
  }

  if (isUrl(target)) {
    const sourceRoot = resolve(positional[1] ?? process.cwd());
    assertDir(sourceRoot, "source directory");
    return {
      mode: "proxy",
      port,
      backend,
      upstream: target.replace(/\/$/, ""),
      sourceRoot,
    };
  }

  const staticRoot = resolve(target);
  assertDir(staticRoot, "target folder");
  return {
    mode: "static",
    port,
    backend,
    staticRoot,
    sourceRoot: staticRoot,
  };
}

function requireBackend(value: string | undefined): Backend {
  if (value === "coolcode" || value === "anthropic") return value;
  throw new ConfigError(`--backend must be "coolcode" or "anthropic", got "${value ?? ""}"`);
}

function assertDir(path: string, label: string): void {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new ConfigError(`That ${label} doesn't exist: ${path}`);
  }
}
