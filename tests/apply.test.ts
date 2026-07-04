import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyEdits, ApplyError } from "../src/fixer/apply.js";

async function fixture(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "rl-apply-"));
  for (const [name, contents] of Object.entries(files)) {
    await writeFile(join(dir, name), contents);
  }
  return dir;
}

test("applies a single unique edit", async () => {
  const dir = await fixture({ "a.css": ".cta { color: red; }" });
  const changed = await applyEdits(dir, [
    { file: "a.css", old_string: "color: red", new_string: "color: blue" },
  ]);
  assert.deepEqual(changed, ["a.css"]);
  assert.equal(await readFile(join(dir, "a.css"), "utf8"), ".cta { color: blue; }");
});

test("composes multiple edits to one file", async () => {
  const dir = await fixture({ "a.css": ".a{color:red}\n.b{color:red}" });
  await applyEdits(dir, [
    { file: "a.css", old_string: ".a{color:red}", new_string: ".a{color:green}" },
    { file: "a.css", old_string: ".b{color:red}", new_string: ".b{color:blue}" },
  ]);
  assert.equal(await readFile(join(dir, "a.css"), "utf8"), ".a{color:green}\n.b{color:blue}");
});

test("rejects a missing old_string without writing", async () => {
  const dir = await fixture({ "a.css": ".cta{}" });
  await assert.rejects(
    applyEdits(dir, [{ file: "a.css", old_string: "nope", new_string: "x" }]),
    ApplyError,
  );
  assert.equal(await readFile(join(dir, "a.css"), "utf8"), ".cta{}");
});

test("rejects an ambiguous (non-unique) old_string", async () => {
  const dir = await fixture({ "a.css": "red red" });
  await assert.rejects(
    applyEdits(dir, [{ file: "a.css", old_string: "red", new_string: "blue" }]),
    ApplyError,
  );
});

test("is atomic: a bad edit aborts the whole batch", async () => {
  const dir = await fixture({ "a.css": "keep", "b.css": "target" });
  await assert.rejects(
    applyEdits(dir, [
      { file: "b.css", old_string: "target", new_string: "changed" },
      { file: "a.css", old_string: "missing", new_string: "x" },
    ]),
    ApplyError,
  );
  // b.css must be untouched because a.css's edit failed validation first.
  assert.equal(await readFile(join(dir, "b.css"), "utf8"), "target");
});
