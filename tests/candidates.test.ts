import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gatherCandidates } from "../src/fixer/candidates.js";
import type { SourceAnchor } from "../src/types.js";

function anchor(overrides: Partial<SourceAnchor>): SourceAnchor {
  return {
    framework: "react",
    file: null,
    line: null,
    column: null,
    selector: "button.cta",
    tagName: "button",
    outerHTML: '<button class="cta">Buy</button>',
    classes: ["cta"],
    inlineStyle: "",
    computedStyles: {},
    matchedRules: [],
    rect: { width: 10, height: 10 },
    ...overrides,
  };
}

test("gathers the anchor file, matched stylesheet, and tailwind config", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rl-cand-"));
  await mkdir(join(dir, "src"));
  await writeFile(join(dir, "src", "Hero.tsx"), "export const Hero = () => null;");
  await writeFile(join(dir, "style.css"), ".cta{background:#eee}");
  await writeFile(join(dir, "tailwind.config.js"), "module.exports = {};");

  const cands = await gatherCandidates(
    dir,
    anchor({
      file: join(dir, "src", "Hero.tsx"),
      matchedRules: [{ href: "/style.css", selectorText: ".cta", cssText: ".cta{background:#eee}" }],
    }),
  );

  const paths = cands.map((c) => c.path);
  assert.ok(paths.includes("src/Hero.tsx"));
  assert.ok(paths.includes("style.css"));
  assert.ok(paths.includes("tailwind.config.js"));
});

test("greps for the class when there is no anchor file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rl-cand-grep-"));
  await mkdir(join(dir, "src"));
  await writeFile(join(dir, "src", "Card.jsx"), 'export const Card = () => <div className="cta" />;');
  await writeFile(join(dir, "src", "Other.jsx"), "export const Other = () => null;");

  const cands = await gatherCandidates(dir, anchor({ file: null, classes: ["cta"] }));
  const paths = cands.map((c) => c.path);
  assert.ok(paths.includes("src/Card.jsx"));
  assert.ok(!paths.includes("src/Other.jsx"));
});
