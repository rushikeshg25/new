#!/usr/bin/env node
// Redline CLI entry. Parses the target, resolves a fix backend, and starts the server.

import { parseArgs, ConfigError } from "../src/config.js";
import { startServer } from "../src/server.js";
import { resolveBackend } from "../src/fixer/index.js";

async function main(): Promise<void> {
  let config;
  try {
    config = parseArgs(process.argv.slice(2));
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
  console.log("  Select an element, describe the fix, and it edits your source.\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
