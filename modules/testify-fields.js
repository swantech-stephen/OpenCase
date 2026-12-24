// Function Module: What happened, written in any window, is a Testify note too (#1428). A box in a window that asks
// "What happened" (a deposit, a dog bite, a scam) is the person's own account, so when they finish writing in it the
// words are kept as a Testify note named for the window and the box. Writing in the box again changes that same note
// (Testify keeps what it said before). The window still saves the words where it always did.

/** The label a box goes by: its label's own words, or its aria-label or placeholder */
window.testifyFieldLabel = function testifyFieldLabel(el) {
  const label = el.closest("label");
  const own = label ? [...label.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(" ") : "";
  return String(own.trim() || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").replace(/\s+/g, " ").trim();
};

/** The note's ref for a box, "Dog bite: What happened", or "" when the box isn't one that tells what happened */
window.testifyFieldRef = function testifyFieldRef(el) {
  if (!el || el.tagName !== "TEXTAREA" || el.dataset.testify === "off") return "";
  const dialog = el.closest("dialog");
  if (!dialog || dialog.querySelector(".tf, .ts")) return "";   // Testify and My statements keep their own notes
  const label = el.dataset.testify || testifyFieldLabel(el);
  if (!el.dataset.testify && !/^what happened/i.test(label)) return "";
  const title = String((dialog.querySelector(".app-dialog-title") || {}).textContent || "").replace(/\s+/g, " ").trim();
  return `${title ? `${title}: ` : ""}${label.replace(/[.,:;(].*$/, "").trim() || "What happened"}`.slice(0, 120);
};

/** Keeps (or changes) the Testify note for a box. Returns { note, added } or null when there was nothing to keep. */
window.keepFieldInTestify = async function keepFieldInTestify(ref, text) {
  const words = String(text || "").trim();
  if (!ref || !window.Testify || window.IS_DEMO) return null;
  const mine = (caseData.testify || []).find(n => n && n.ref === ref && n.from === "window" && !n.archived);
  if (mine) {
    if (!words) return null;   // clearing the box doesn't take back what was written
    const out = await editTestifyNote(mine.id, { text: words });
    return out.note && !out.unchanged ? { note: out.note, added: false } : null;
  }
  if (words.length < 12) return null;
  const out = await addTestifyNote({ text: words }, { ref });
  if (!out.note) return null;
  out.note.from = "window";
  saveCaseState();
  return { note: out.note, added: true };
};

// Capture phase: the window may redraw itself on the same change, so the box is read before that
document.addEventListener("change", e => {
  const ref = testifyFieldRef(e.target);
  if (!ref) return;
  const text = e.target.value;
  setTimeout(async () => {
    const kept = await keepFieldInTestify(ref, text);
    if (kept && kept.added && window.notify) notify(`${tr("Kept in Testify too")} (${kept.note.id})`);
  }, 0);
}, true);
