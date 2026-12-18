// Function Module: keep the next click when a dialog panel redraws on "change".
// Most panels redraw their whole body when a field changes. The browser fires "change" as focus is leaving the
// field, before the field the person clicked (or tabbed to) gets focus, so the redraw replaced that field and the
// click was lost. A field changed by a person inside an app dialog now runs its "change" handlers a moment later,
// once focus has moved; after they run, focus goes back to the same field in the new markup, and text typed in
// unbound fields (ones with an id, like add rows) that the redraw cleared is put back. data-change-now opts out.
(function () {
  const FOCUSABLE = "input, select, textarea, button, [tabindex]";
  const keyOf = (el, root) => {
    if (!el || el === root || !root.contains(el) || !el.matches?.(FOCUSABLE)) return null;
    if (el.id) return { sel: `#${CSS.escape(el.id)}` };
    const attrs = [...el.attributes].filter(a => /^data-|^name$|^aria-label$/.test(a.name));
    if (attrs.length) return { sel: el.tagName.toLowerCase() + attrs.map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join("") };
    return { index: [...root.querySelectorAll(FOCUSABLE)].indexOf(el) };
  };
  const find = (key, root) => key.sel ? root.querySelector(key.sel) : root.querySelectorAll(FOCUSABLE)[key.index] || null;
  const typedFields = root => [...root.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea")]
    .filter(el => el.id).map(el => ({ key: keyOf(el, root), value: el.value })).filter(x => x.key && x.value);

  document.addEventListener("change", ev => {
    const field = ev.target, root = field.closest?.("dialog.app-dialog");
    if (!root || !ev.isTrusted || field.type === "file" || field.dataset?.changeNow !== undefined) return;
    ev.stopImmediatePropagation();
    setTimeout(() => {
      if (!field.isConnected) return;
      const focus = keyOf(document.activeElement, root), typed = typedFields(root).filter(x => !(x.key.sel && field.matches(x.key.sel)));
      field.dispatchEvent(new Event("change", { bubbles: true }));
      if (field.isConnected) return; // nothing was redrawn
      for (const x of typed) { const el = find(x.key, root); if (el && !el.value && el !== document.activeElement) el.value = x.value; }
      if (focus && !root.contains(document.activeElement)) find(focus, root)?.focus();
    }, 0);
  }, true);
})();
