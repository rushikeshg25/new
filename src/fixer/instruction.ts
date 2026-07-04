// Turns a selection (source anchor) + the user's plain-language request into a
// precise brief. cool-code consumes this directly; the Claude backend embeds it
// in the user message.

import type { SourceAnchor } from "../types.js";

export function buildInstruction(prompt: string, anchor: SourceAnchor): string {
  const lines: string[] = [];

  lines.push(`A user is visually editing their running website and selected one element.`);
  lines.push(`They asked for this change: "${prompt.trim()}"`);
  lines.push("");
  lines.push(`The selected element:`);
  lines.push(`- tag/selector: ${anchor.tagName} (${anchor.selector})`);
  lines.push(`- rendered HTML: ${truncate(anchor.outerHTML, 600)}`);
  if (anchor.classes.length) lines.push(`- classes: ${anchor.classes.join(" ")}`);
  if (anchor.inlineStyle) lines.push(`- inline style: ${anchor.inlineStyle}`);

  if (anchor.file) {
    const at = anchor.line ? `${anchor.file}:${anchor.line}` : anchor.file;
    lines.push(`- source location (${anchor.framework}, dev build): ${at}`);
  } else {
    lines.push(
      `- source location: unknown (production build or no dev anchors) — locate it by` +
        ` searching for the rendered HTML / selector above`,
    );
  }

  if (anchor.matchedRules.length) {
    lines.push("");
    lines.push(`CSS rules currently applied to it:`);
    for (const rule of anchor.matchedRules.slice(0, 8)) {
      const where = rule.href ? ` (${rule.href})` : "";
      lines.push(`- ${truncate(rule.cssText, 200)}${where}`);
    }
  }

  lines.push("");
  lines.push(
    `Make the minimal edit that satisfies the request, in the project's existing idiom` +
      ` (Tailwind utility classes, CSS modules, or the component's own CSS — match what's` +
      ` already there; don't invent a new styling system). Prefer editing the rule/classes` +
      ` already styling the element. Don't reformat unrelated code.`,
  );

  return lines.join("\n");
}

function truncate(value: string, max: number): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max) + "…" : flat;
}
