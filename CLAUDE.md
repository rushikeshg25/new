# CLAUDE.md

Guidance for working in this repository.

## What this is

Redline is a local dev tool: open your running website through it, draw a box over an element, describe a fix in plain language, and it edits the real source. See `README.md` for user-facing docs.

## Commands

- `npm run dev -- <target> [sourceDir]` — run the tool (`tsx`, no build step)
- `npm test` — unit + integration tests (`node --test` via `tsx`)
- `npm run typecheck` — `tsc --noEmit`

## Architecture

Two run modes, one server:
- **static** — target is a folder; the server serves files and injects the overlay.
- **proxy** — target is a dev-server URL; the server reverse-proxies it (injecting into HTML, passing the HMR WebSocket through) so framework HMR keeps working.

The **overlay** (`overlay/overlay.js`, plain browser JS in a Shadow DOM) is injected into the page and owns the whole UX: selection, snap-to-element, `extractSourceAnchor`, the prompt popover, scanline, and toasts. It POSTs to `/__redline/fix` and `/__redline/undo`.

The **fix engine** (`src/fixer/`) is pluggable:
- `coolcode.ts` shells out to `cool-code exec` (the user's CLI agent applies the edits).
- `anthropic.ts` calls `claude-opus-4-8` with a strict edit schema and applies edits itself (`apply.ts`, validate-all-then-write + one repair round).
- `index.ts` picks a backend and snapshots the source tree (`snapshot.ts`) before every fix for undo.

## Conventions

- TypeScript, ESM, Node built-ins where possible; the only runtime dep is `@anthropic-ai/sdk`.
- `overlay/*` is browser code (not typechecked) — keep it plain JS/CSS, no build.
- LLM work uses `claude-opus-4-8` with adaptive thinking. Consult the `claude-api` skill before changing API calls.
- Source anchors are dev-only (`_debugSource`, Astro attrs); always keep the no-anchor fallback path working.

## Related

`cool-code` (the fix agent) lives at `/Users/rushikeshghotekar/Projects/cool-code`; its headless `exec` subcommand is what Redline calls.
