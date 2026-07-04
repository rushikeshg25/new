# Redline

**Point at what's wrong on your running website, say it in plain words, and Redline edits the real source.**

Open your site through Redline, press <kbd>⌥R</kbd>, draw a box over any element — it snaps to the DOM node beneath — then describe the change ("make this button bigger and blue", "this heading is off-center"). Redline resolves *what* you pointed at and *where it lives in source*, hands that to a fix engine, and the change lands in your actual files. Every fix is a click away from undo.

It works on any web project — a folder of static HTML, or a framework dev server (Vite / Next / Astro).

---

## How it works

Redline is the eyes and the pointing finger; a coding agent is the hands.

1. **Serve** — Redline serves your site and injects a small overlay. For a folder it serves the files directly; for a dev server it runs as a reverse proxy in front of it (so the framework's HMR keeps working).
2. **Select** — the overlay's rectangle snaps to the smallest element containing your box and reads a **source anchor** for it: React's dev `_debugSource` (file + line), Astro's `data-astro-source-*`, or — as a fallback — the element's HTML, selector, and the CSS rules currently styling it.
3. **Fix** — the selection plus your prompt becomes a precise instruction sent to a fix backend, which edits the source. HMR (or a reload) shows the result.
4. **Undo** — every fix is preceded by a source snapshot; one click reverts it.

## Fix engines

Redline has a pluggable fix engine with two backends:

- **cool-code** (default) — delegates to the [`cool-code`](https://github.com/rushikeshg25/cool-code) CLI agent via its headless `exec` command. cool-code locates and edits the code with its own tools.
- **Claude API** — calls `claude-opus-4-8` with a strict edit schema and applies the returned edits itself (validate-all-then-write, with one automatic repair round). Used when cool-code isn't on `PATH`.

Redline picks whichever is available; force one with `--backend coolcode|anthropic`.

---

## Usage

```bash
npm install

# Static site — point at a folder
npm run dev -- ./samples/html

# Framework — run your dev server, then point Redline at it (+ its source dir)
npm --prefix samples/vite-react run dev      # → http://localhost:5173
npm run dev -- http://localhost:5173 ./samples/vite-react
```

Then open **http://localhost:7007** (or the `--port` you set) and press <kbd>⌥R</kbd>.

### Options

| Arg | Meaning |
|---|---|
| `<target>` | A folder (static mode) or a dev-server URL (proxy mode) |
| `[sourceDir]` | Proxy mode: where edits are applied (defaults to cwd) |
| `--port N` | Port Redline listens on (default `7007`) |
| `--backend coolcode\|anthropic` | Force a fix engine |

### Requirements

- **cool-code backend**: `cool-code` on your `PATH` with a provider key set (e.g. `GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY`).
- **Claude backend**: `ANTHROPIC_API_KEY`.

Selecting and reading source anchors needs no key — only applying a fix does.

---

## Keyboard

| Key | Action |
|---|---|
| <kbd>⌥R</kbd> | Toggle selection mode |
| <kbd>Enter</kbd> | Submit the fix (in the prompt) |
| <kbd>Esc</kbd> | Cancel the current selection |

## Notes & limits

- **Dev builds give the best precision.** Source anchors (`_debugSource`, Astro attrs) exist only in dev. Production builds and Next.js Server Components fall back to locating the code from the selection.
- Snapshots and backups live in `.redline/` — add it to `.gitignore`.

## Layout

```
bin/redline.ts     CLI entry
src/               server, static/proxy, snapshot, config, types
src/fixer/         pluggable fix engine (cool-code + Claude backends)
overlay/           the injected browser overlay (selection + UI)
samples/           a static HTML app and a Vite+React app to try it on
```
