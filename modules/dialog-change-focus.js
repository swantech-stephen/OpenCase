// Function Module: keep the next click when a dialog panel redraws on "change".
// Most panels redraw their whole body when a field changes. For text, number and date fields the browser fires
// "change" as focus is leaving the field, before the field the person clicked (or tabbed to) gets focus, so the
// redraw replaced that field and the click was lost. Such a change inside an app dialog now runs its handlers as
// soon as the next field has focus (or right after, when nothing takes focus), before anything is typed there; then
// the field with focus is moved into the new markup in place of its copy (keeping the caret), and text typed in an
// add row (a class ending in "-add") that the redraw cleared is put back. Checkboxes, radios and selects fire change
// on the click itself and run at once. data-change-now on a field opts out.
(function () {
  const FOCUSABLE = "input, select, textarea, button, [tabindex]";
  const DEFERRED = "textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=color]):not([type=button]):not([type=submit])";
  const keyOf = (el, root) => {
    if (!el || el === root || !root.contains(el) || !el.matches?.(FOCUSABLE)) return null;
    if (el.id) return { sel: `#${CSS.escape(el.id)}` };
    const attrs = [...el.attributes].filter(a => /^data-|^name$|^aria-label$/.test(a.name));
    if (attrs.length) return { sel: el.tagName.toLowerCase() + attrs.map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join("") };
    return { index: [...root.querySelectorAll(FOCUSABLE)].indexOf(el) };
  };
  const find = (key, root) => key.sel ? root.querySelector(key.sel) : root.querySelectorAll(FOCUSABLE)[key.index] || null;
  const inAddRow = (el, root) => { for (let n = el.parentElement; n && n !== root; n = n.parentElement) if ([...n.classList].some(c => /-add$/.test(c))) return true; return false; };
  const typedInRows = root => [...root.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea")]
    .filter(el => el.value && el.value !== el.defaultValue && inAddRow(el, root)).map(el => ({ key: keyOf(el, root), value: el.value })).filter(x => x.key);

  let pending = null;
  const runPending = () => { const r = pending; pending = null; if (r) r(); };
  document.addEventListener("focusin", runPending, true);

  document.addEventListener("change", ev => {
    const field = ev.target, root = field.closest?.("dialog.app-dialog");
    // Checkboxes, radios, selects and file pickers fire change on the click itself, not on leaving the field.
    if (!root || !ev.isTrusted || !field.matches?.(DEFERRED) || field.dataset?.changeNow !== undefined) return;
    ev.stopImmediatePropagation();
    runPending();
    const run = () => {
      if (!field.isConnected) return;
      const active = document.activeElement, focus = keyOf(active, root), typed = typedInRows(root).filter(x => !(x.key.sel && field.matches(x.key.sel)));
      field.dispatchEvent(new Event("change", { bubbles: true }));
      if (field.isConnected) return; // nothing was redrawn
      for (const x of typed) { const el = find(x.key, root); if (el && !el.value) el.value = x.value; }
      if (!focus || root.contains(document.activeElement)) return;
      // Put the very field being typed in back in place of its redrawn copy, so the caret and what's typed stay.
      const again = find(focus, root);
      if (again && active.matches?.(DEFERRED) && again.tagName === active.tagName && again.type === active.type && !again.contains(active)) { again.replaceWith(active); active.focus(); }
      else again?.focus();
    };
    pending = run;
    setTimeout(() => { if (pending === run) runPending(); }, 0);
  }, true);
})();
