// Function Module: nameUnlabeledFields. A text box, list or text area with no label of its own (no <label>, aria-label,
// aria-labelledby or title) gets its placeholder as its name, so a screen reader says what the field is for and not
// just "edit text". Windows should still label their fields; this covers the ones that only have a placeholder.

/** Names every unlabeled field under root that has a placeholder; returns how many it named */
window.nameUnlabeledFields = function nameUnlabeledFields(root = document.body) {
  if (!root || !root.querySelectorAll) return 0;
  let n = 0;
  const fields = root.matches && root.matches("input, textarea") ? [root] : root.querySelectorAll("input[placeholder], textarea[placeholder]");
  for (const el of fields) {
    const ph = (el.getAttribute("placeholder") || "").trim();
    if (!ph || el.type === "hidden" || el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby") || el.title || el.closest("label")) continue;
    if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) continue;
    // a long example ("1. Plaintiff signed the lease…") is cut at its first line
    el.setAttribute("aria-label", ph.split("\n")[0].replace(/^e\.g\.\s*/i, "").slice(0, 120));
    n++;
  }
  return n;
};

/** Keeps naming them as windows are drawn */
window.watchUnlabeledFields = function watchUnlabeledFields() {
  if (window.fieldNameObserver || typeof MutationObserver !== "function") return;
  nameUnlabeledFields();
  let queued = false;
  window.fieldNameObserver = new MutationObserver(records => {
    if (queued || !records.some(r => r.addedNodes.length)) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; nameUnlabeledFields(); });
  });
  window.fieldNameObserver.observe(document.body, { childList: true, subtree: true });
};
