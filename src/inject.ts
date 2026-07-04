// Injects the Redline overlay assets into an HTML document. The overlay renders
// the entire tool UI (selection reticle, prompt popover, status) on top of the
// real page, so there is no separate chrome or iframe.

const TAGS =
  '<link rel="stylesheet" href="/__redline/overlay.css">' +
  '<script type="module" src="/__redline/overlay.js"></script>';

/** Insert the overlay tags before </body> (or </html>, or append as a fallback). */
export function injectOverlay(html: string): string {
  if (html.includes("/__redline/overlay.js")) return html; // already injected
  const lower = html.toLowerCase();
  const bodyClose = lower.lastIndexOf("</body>");
  if (bodyClose !== -1) {
    return html.slice(0, bodyClose) + TAGS + html.slice(bodyClose);
  }
  const htmlClose = lower.lastIndexOf("</html>");
  if (htmlClose !== -1) {
    return html.slice(0, htmlClose) + TAGS + html.slice(htmlClose);
  }
  return html + TAGS;
}

/** True if a Content-Type looks like an HTML document we should inject into. */
export function isHtml(contentType: string | undefined | null): boolean {
  return !!contentType && contentType.toLowerCase().includes("text/html");
}
