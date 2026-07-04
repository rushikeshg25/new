// Redline overlay — injected into the target page. Owns the whole tool UX:
// activation, rectangular selection that snaps to a DOM element, source-anchor
// extraction, the prompt popover, the working scanline, and result toasts.
// Rendered inside a Shadow DOM so host-page styles can't collide with ours.

(() => {
  if (window.__redlineLoaded) return;
  window.__redlineLoaded = true;

  const host = document.createElement("div");
  host.id = "redline-host";
  host.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = "/__redline/overlay.css";
  root.appendChild(style);

  root.innerHTML += `
    <div class="rl-capture" hidden></div>
    <div class="rl-box" hidden><div class="rl-readout"></div><div class="rl-scan"></div></div>
    <div class="rl-panel">
      <button class="rl-toggle" aria-pressed="false" title="Toggle selection (⌥R)">
        <span class="rl-dot"></span><span class="rl-label">Redline</span>
      </button>
      <button class="rl-undo" aria-label="Undo last fix" title="Undo last fix" hidden>Undo</button>
    </div>
    <form class="rl-prompt" aria-label="Describe the fix" hidden>
      <div class="rl-prompt-head"><span class="rl-target"></span></div>
      <textarea class="rl-input" rows="2" aria-label="Fix description" placeholder="Describe the fix — e.g. make this bigger and blue"></textarea>
      <div class="rl-prompt-actions">
        <span class="rl-hint">Enter to fix · Esc to cancel</span>
        <button type="submit" class="rl-fix">Fix this</button>
      </div>
    </form>
    <div class="rl-toast" role="status" aria-live="polite" hidden></div>
  `;

  const $ = (sel) => root.querySelector(sel);
  const capture = $(".rl-capture");
  const box = $(".rl-box");
  const readout = $(".rl-readout");
  const toggle = $(".rl-toggle");
  const undoBtn = $(".rl-undo");
  const promptForm = $(".rl-prompt");
  const promptInput = $(".rl-input");
  const promptTarget = $(".rl-target");
  const toast = $(".rl-toast");

  let active = false;
  let dragging = false;
  let busy = false; // a fix or undo is in flight
  let start = null;
  let selection = null; // { element, anchor, rect }
  const fixBtn = $(".rl-fix");

  // Show which fix engine is active in the toggle tooltip.
  fetch("/__redline/config")
    .then((r) => r.json())
    .then((cfg) => {
      const label = cfg.backend === "coolcode" ? "cool-code" : "Claude API";
      toggle.title = `Redline · ${label} · ⌥R to select`;
    })
    .catch(() => {});

  // ---- activation ----------------------------------------------------------
  function setActive(on) {
    active = on;
    host.style.pointerEvents = on ? "auto" : "none";
    capture.hidden = !on;
    toggle.classList.toggle("rl-on", on);
    toggle.setAttribute("aria-pressed", String(on));
    if (on && !hintShown) {
      hintShown = true;
      showToast("Draw a box over any element, then describe the fix.", "hint");
    }
    if (!on) clearSelection();
  }
  let hintShown = false;
  toggle.addEventListener("click", () => setActive(!active));
  document.addEventListener("keydown", (e) => {
    if (e.altKey && (e.key === "r" || e.key === "R")) {
      e.preventDefault();
      setActive(!active);
    } else if (e.key === "Escape" && active) {
      clearSelection();
    }
  });

  // ---- rectangular selection ----------------------------------------------
  capture.addEventListener("pointerdown", (e) => {
    dragging = true;
    start = { x: e.clientX, y: e.clientY };
    hidePrompt();
    drawBox(start.x, start.y, 0, 0);
  });
  capture.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const x = Math.min(start.x, e.clientX);
    const y = Math.min(start.y, e.clientY);
    drawBox(x, y, Math.abs(e.clientX - start.x), Math.abs(e.clientY - start.y));
  });
  capture.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    dragging = false;
    const rect = {
      x: Math.min(start.x, e.clientX),
      y: Math.min(start.y, e.clientY),
      w: Math.abs(e.clientX - start.x),
      h: Math.abs(e.clientY - start.y),
    };
    snapToElement(rect);
  });

  function drawBox(x, y, w, h) {
    box.hidden = false;
    box.style.transform = `translate(${x}px, ${y}px)`;
    box.style.width = `${w}px`;
    box.style.height = `${h}px`;
  }

  function snapToElement(rect) {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    // Look through our own overlay to the real page beneath.
    capture.style.pointerEvents = "none";
    const stack = document.elementsFromPoint(cx, cy).filter((el) => !host.contains(el));
    capture.style.pointerEvents = "";
    let target = stack[0];
    // A click on empty space (body/html) dismisses instead of selecting the page.
    if (!target || target === document.body || target === document.documentElement) {
      return clearSelection();
    }

    // Climb to the smallest ancestor that fully contains the drawn box.
    if (rect.w > 4 && rect.h > 4) {
      let el = target;
      while (el && el !== document.body) {
        const r = el.getBoundingClientRect();
        if (r.left <= rect.x && r.top <= rect.y && r.right >= rect.x + rect.w && r.bottom >= rect.y + rect.h) {
          target = el;
          break;
        }
        el = el.parentElement;
      }
    }

    const r = target.getBoundingClientRect();
    drawBox(r.left, r.top, r.width, r.height);
    const anchor = extractSourceAnchor(target, r);
    selection = { element: target, anchor, rect: r };
    showReadout(anchor);
    showPrompt(r);
  }

  function clearSelection() {
    box.hidden = true;
    selection = null;
    hidePrompt();
  }

  function showReadout(anchor) {
    const where = anchor.file
      ? ` · ${anchor.file.split(/[/\\]/).pop()}${anchor.line ? ":" + anchor.line : ""}`
      : "";
    readout.textContent = `${anchor.selector} · ${Math.round(anchor.rect.width)}×${Math.round(anchor.rect.height)}${where}`;
  }

  // ---- prompt popover ------------------------------------------------------
  function showPrompt(r) {
    promptTarget.textContent = selection.anchor.file
      ? selection.anchor.file.split(/[/\\]/).pop()
      : selection.anchor.tagName;
    promptForm.hidden = false;
    const top = Math.min(r.bottom + 12, window.innerHeight - 160);
    const left = Math.min(r.left, window.innerWidth - 360);
    promptForm.style.transform = `translate(${Math.max(12, left)}px, ${Math.max(12, top)}px)`;
    promptInput.value = "";
    promptInput.focus();
  }
  function hidePrompt() {
    promptForm.hidden = true;
  }
  promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      promptForm.requestSubmit();
    }
  });
  promptForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const prompt = promptInput.value.trim();
    if (prompt && selection) submitFix(prompt, selection.anchor);
  });

  // ---- submit + working state ---------------------------------------------
  async function submitFix(prompt, anchor) {
    if (busy) return;
    busy = true;
    fixBtn.disabled = true;
    hidePrompt();
    box.classList.add("rl-working");
    showToast("Fixing…", "working");
    try {
      const res = await fetch("/__redline/fix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, anchor }),
      });
      const data = await res.json();
      box.classList.remove("rl-working");
      if (data.ok) {
        const files = data.changedFiles?.length ? ` — ${data.changedFiles.length} file${data.changedFiles.length > 1 ? "s" : ""} changed` : "";
        showToast((data.summary || "Fixed") + files, "ok");
        undoBtn.hidden = false;
        clearSelection();
      } else {
        showToast(data.error || "Couldn't apply that fix.", "error");
      }
    } catch (err) {
      box.classList.remove("rl-working");
      showToast("Redline couldn't reach the server.", "error");
    } finally {
      busy = false;
      fixBtn.disabled = false;
    }
  }

  undoBtn.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      showToast("Undoing…", "working");
      const res = await fetch("/__redline/undo", { method: "POST" });
      const data = await res.json();
      showToast(data.ok ? "Reverted the last fix." : data.error || "Nothing to undo.", data.ok ? "ok" : "error");
      if (data.ok) undoBtn.hidden = true;
    } finally {
      busy = false;
    }
  });

  let toastTimer;
  function showToast(text, kind) {
    toast.textContent = text;
    toast.className = `rl-toast rl-${kind}`;
    toast.hidden = false;
    clearTimeout(toastTimer);
    if (kind !== "working") toastTimer = setTimeout(() => (toast.hidden = true), 4000);
  }

  // ---- source anchor extraction -------------------------------------------
  function extractSourceAnchor(el, rect) {
    const base = {
      framework: "unknown",
      file: null,
      line: null,
      column: null,
      selector: cssPath(el),
      tagName: el.tagName.toLowerCase(),
      outerHTML: el.outerHTML.slice(0, 2000),
      classes: [...el.classList],
      inlineStyle: el.getAttribute("style") || "",
      computedStyles: computed(el),
      matchedRules: matchedRules(el),
      rect: { width: rect.width, height: rect.height },
    };

    // 1. React dev fiber → _debugSource
    const react = reactSource(el);
    if (react) return { ...base, framework: "react", file: react.fileName, line: react.lineNumber, column: react.columnNumber ?? null };

    // 2. Astro dev source attributes
    const astro = el.closest("[data-astro-source-file]");
    if (astro) {
      const loc = astro.getAttribute("data-astro-source-loc") || "";
      const line = Number(loc.split(":")[0]) || null;
      return { ...base, framework: "astro", file: astro.getAttribute("data-astro-source-file"), line };
    }

    // 3. Plain HTML page → backend locates within the served document
    if (!react && !astro && document.querySelector("script[type]") === null) {
      return { ...base, framework: "html" };
    }
    return base;
  }

  function reactSource(el) {
    let node = el;
    for (let i = 0; i < 6 && node; i++) {
      const key = Object.keys(node).find(
        (k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"),
      );
      if (key) {
        let fiber = node[key];
        for (let depth = 0; depth < 12 && fiber; depth++) {
          if (fiber._debugSource && fiber._debugSource.fileName) return fiber._debugSource;
          fiber = fiber._debugOwner || fiber.return;
        }
      }
      node = node.parentElement;
    }
    return null;
  }

  function computed(el) {
    const cs = getComputedStyle(el);
    const keys = ["color", "background-color", "font-size", "font-weight", "padding", "margin", "display", "border-radius"];
    const out = {};
    for (const k of keys) out[k] = cs.getPropertyValue(k);
    return out;
  }

  function matchedRules(el) {
    const rules = [];
    for (const sheet of document.styleSheets) {
      let cssRules;
      try {
        cssRules = sheet.cssRules;
      } catch {
        continue; // cross-origin sheet
      }
      for (const rule of cssRules) {
        if (rule.selectorText) {
          try {
            if (el.matches(rule.selectorText)) {
              rules.push({ href: sheet.href, selectorText: rule.selectorText, cssText: rule.cssText });
            }
          } catch {
            /* invalid selector for matches() */
          }
        }
        if (rules.length >= 12) break;
      }
    }
    return rules;
  }

  function cssPath(el) {
    if (el.id) return `#${el.id}`;
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 4 && node !== document.body) {
      let part = node.tagName.toLowerCase();
      if (node.classList.length) part += "." + [...node.classList].slice(0, 2).join(".");
      const parent = node.parentElement;
      if (parent) {
        const sibs = [...parent.children].filter((c) => c.tagName === node.tagName);
        if (sibs.length > 1) part += `:nth-of-type(${sibs.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(" > ");
  }
})();
