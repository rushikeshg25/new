import { test } from "node:test";
import assert from "node:assert/strict";
import { injectOverlay, isHtml } from "../src/inject.js";

test("overlay tags are inserted before </body>", () => {
  const out = injectOverlay("<html><body><h1>hi</h1></body></html>");
  assert.match(out, /<script type="module" src="\/__redline\/overlay\.js"><\/script><\/body>/);
  assert.ok(out.indexOf("/__redline/overlay.css") < out.indexOf("</body>"));
});

test("falls back to </html> when there is no body", () => {
  const out = injectOverlay("<html><h1>hi</h1></html>");
  assert.ok(out.includes("/__redline/overlay.js"));
  assert.ok(out.indexOf("/__redline/overlay.js") < out.indexOf("</html>"));
});

test("appends when neither body nor html close is present", () => {
  const out = injectOverlay("<h1>hi</h1>");
  assert.ok(out.endsWith("</script>"));
});

test("does not double-inject", () => {
  const once = injectOverlay("<body></body>");
  const twice = injectOverlay(once);
  assert.equal(once, twice);
  assert.equal((twice.match(/overlay\.js/g) || []).length, 1);
});

test("isHtml only matches text/html", () => {
  assert.ok(isHtml("text/html; charset=utf-8"));
  assert.ok(!isHtml("application/javascript"));
  assert.ok(!isHtml(undefined));
});
