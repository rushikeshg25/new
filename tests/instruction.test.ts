import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInstruction } from "../src/fixer/instruction.js";
import type { SourceAnchor } from "../src/types.js";

function anchor(overrides: Partial<SourceAnchor> = {}): SourceAnchor {
  return {
    framework: "react",
    file: "src/components/Hero.tsx",
    line: 41,
    column: 6,
    selector: "main > button.cta",
    tagName: "button",
    outerHTML: '<button class="cta">Buy</button>',
    classes: ["cta"],
    inlineStyle: "",
    computedStyles: {},
    matchedRules: [{ href: "/style.css", selectorText: ".cta", cssText: ".cta{background:#eee}" }],
    rect: { width: 120, height: 40 },
    ...overrides,
  };
}

test("includes the prompt, source location, and matched rule", () => {
  const text = buildInstruction("make it blue", anchor());
  assert.match(text, /make it blue/);
  assert.match(text, /Hero\.tsx:41/);
  assert.match(text, /\.cta\{background:#eee\}/);
});

test("flags an unknown source location for fallback locating", () => {
  const text = buildInstruction("center this", anchor({ framework: "unknown", file: null, line: null }));
  assert.match(text, /source location: unknown/i);
  assert.match(text, /searching/i);
});
