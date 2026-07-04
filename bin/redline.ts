#!/usr/bin/env node
// Redline CLI entry. Parses the target, resolves a fix backend, and starts the server.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseArgs, ConfigError } from "../src/config.js";
import { startServer } from "../src/server.js";
import { resolveBackend } from "../src/fixer/index.js";

const HELP = `
Redline — point at a running site, describe the fix, edit the source.

Usage:
  redline <folder>                       serve a static site
  redline <url> [sourceDir]              proxy a dev server (Vite/Next/Astro)

Options:
  --port N                 port to listen on (default 7007)
  --backend coolcode|anthropic   force a fix engine
  -h, --help               show this help
  -v, --version            show the version
`;

function version(): string {
  const pkg = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
  return JSON.parse(readFileSync(pkg, "utf8")).version as string;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes("-h") || argv.includes("--help")) {
    console.log(HELP);
    return;
  }
  if (argv.includes("-v") || argv.includes("--version")) {
    console.log(version());
    return;
  }

  let config;
  try {
    config = parseArgs(argv);
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`\n${err.message}\n`);
      process.exit(1);
    }
    throw err;
  }

  const backend = await resolveBackend(config.backend);

  await startServer(config, backend);

  const target = config.mode === "proxy" ? config.upstream : config.staticRoot;
  console.log(`\n  Redline is watching ${target}`);
  console.log(`  Open  →  http://localhost:${config.port}`);
  console.log(`  Fix engine: ${backend === "coolcode" ? "cool-code" : "Claude API"}\n`);
  if (backend === "anthropic" && !process.env.ANTHROPIC_API_KEY) {
    console.log("  Note: set ANTHROPIC_API_KEY before applying a fix.\n");
  }
  console.log("  Select an element, describe the fix, and it edits your source.\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
