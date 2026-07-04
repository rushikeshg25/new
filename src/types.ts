// Shared types across the Redline server, overlay, and fix engine.

/** How Redline is serving the target site. */
export type Mode = "static" | "proxy";

/** Which fix-engine backend applies the change. */
export type Backend = "coolcode" | "anthropic";

export interface RedlineConfig {
  mode: Mode;
  /** Port Redline's own server listens on. */
  port: number;
  /** Absolute path to the project's source root (where edits are applied). */
  sourceRoot: string;
  /** Static mode only: absolute path to the directory of files we serve. */
  staticRoot?: string;
  /** Proxy mode only: origin of the target dev server, e.g. http://localhost:5173. */
  upstream?: string;
  /** Which fix backend to use. */
  backend: Backend;
}

/** A single matched CSS rule for the selected element. */
export interface MatchedRule {
  href: string | null;
  selectorText: string;
  cssText: string;
}

/**
 * A source anchor for a selected DOM element. Framework-specific extractors fill
 * `file`/`line` when a dev-mode source location is available; otherwise the fixer
 * locates the code from `outerHTML` + `selector` + `matchedRules`.
 */
export interface SourceAnchor {
  framework: "react" | "astro" | "html" | "unknown";
  file: string | null;
  line: number | null;
  column: number | null;
  selector: string;
  tagName: string;
  outerHTML: string;
  classes: string[];
  inlineStyle: string;
  computedStyles: Record<string, string>;
  matchedRules: MatchedRule[];
  /** Rendered size of the element, for the reticle readout. */
  rect: { width: number; height: number };
}

/** Request body for POST /__redline/fix. */
export interface FixRequest {
  prompt: string;
  anchor: SourceAnchor;
}

/** A verbatim string replacement Backend B (Claude API) asks us to apply. */
export interface Edit {
  file: string;
  old_string: string;
  new_string: string;
  reason?: string;
}

/** Normalized result returned to the overlay after a fix attempt. */
export interface FixResult {
  ok: boolean;
  backend: Backend;
  summary: string;
  changedFiles: string[];
  /** True when the source could not be pinned and the fixer had to search. */
  searched: boolean;
  error?: string;
}
