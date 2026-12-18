// Function Module: Warn before closing a panel with an item not added (#1029). When a panel (an app dialog whose
// only action is Close) is closed with Close or Escape while an add row (a class ending in "-add") still has
// text typed in it, ask: Add it, Discard, or Keep editing. open-dialog.js calls this before it closes.
(function () {
  const TYPED = "input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]):not([type=button]), textarea";
  const rows = dialog => [...dialog.querySelectorAll(".app-dialog-content *")].filter(n => [...n.classList].some(c => /-add$/.test(c)));
  // Only what the person typed: a field still showing the value it was drawn with (like today's date) doesn't count.
  const typedIn = row => [...row.querySelectorAll(TYPED)].filter(el => el.value.trim() && el.value !== el.defaultValue);
  const pending = dialog => rows(dialog).filter(r => typedIn(r).length && r.querySelector("button"));
  const tick = () => new Promise(r => setTimeout(r, 0));

  /** Resolves "close" when the panel may close, "keep" when it should stay open */
  window.dialogUnsavedCheck = async function dialogUnsavedCheck(dialog) {
    if (dialog.querySelectorAll(".app-dialog-actions button").length !== 1) return "close";
    const left = pending(dialog);
    if (!left.length) return "close";
    const what = left.map(r => typedIn(r).map(el => el.value.trim()).join(", ")).join("; ");
    const pick = await openDialog({ title: "Add what you typed?", message: `"${what.length > 120 ? what.slice(0, 117) + "..." : what}" isn't added yet.`,
      actions: [{ label: "Add it", value: "add", variant: "primary" }, { label: "Discard", value: "discard" }, { label: "Keep editing", value: "cancel" }] });
    if (pick === "discard") return "close";
    if (pick !== "add") return "keep";
    for (const r of left) { [...r.querySelectorAll("button")].pop().click(); await tick(); }
    await tick();
    // A row the panel refused (a required field missing) still has its text: stay open so the message can be read.
    return pending(dialog).length ? "keep" : "close";
  };
})();
