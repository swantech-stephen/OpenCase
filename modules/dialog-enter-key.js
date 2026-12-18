// Function Module: Enter in a panel (#1028). Panels are app dialogs whose only action is Close. Enter in one of
// their fields used to submit the dialog's form, closing the panel and dropping what was typed. Now Enter in a
// field of an add row (an element with a class ending in "-add") presses that row's Add button and puts the
// cursor back in the row's first field; Enter in any other field saves it (as leaving the field would) and keeps
// the panel open. Dialogs with more than one action (OK and Cancel) keep Enter to submit. Textareas keep new lines.
(function () {
  const TEXTLIKE = /^(text|number|date|email|tel|url|search|time|datetime-local|month|password)$/;
  const rowOf = (el, root) => {
    for (let n = el.parentElement; n && n !== root; n = n.parentElement) if ([...n.classList].some(c => /-add$/.test(c))) return n;
    return null;
  };
  const selectorOf = row => "." + [...row.classList].find(c => /-add$/.test(c));
  const firstField = row => row.querySelector("input:not([type=hidden]):not([type=file]), select, textarea");

  document.addEventListener("keydown", ev => {
    const field = ev.target, root = field.closest?.("dialog.app-dialog");
    if (!root || ev.key !== "Enter" || ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
    if (!(field.tagName === "INPUT" && TEXTLIKE.test(field.type)) && field.tagName !== "SELECT") return;
    if (root.querySelectorAll(".app-dialog-actions button").length > 1) return;
    ev.preventDefault();
    const row = rowOf(field, root), add = row && [...row.querySelectorAll("button")].pop();
    if (add) {
      const sel = selectorOf(row), index = [...root.querySelectorAll(sel)].indexOf(row);
      add.click();
      setTimeout(() => { const again = root.querySelectorAll(sel)[index]; const f = again && firstField(again); if (f) f.focus(); }, 0);
      return;
    }
    // Leaving and coming back fires "change" the way a click elsewhere would, so the field is saved.
    field.blur();
    if (field.isConnected) field.focus();
  });
})();
