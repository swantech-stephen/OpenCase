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

/** The one-line What happened box a button adds a row from: the box beside it (within a few levels up), or null */
window.testifyRowBox = function testifyRowBox(button) {
  if (!button || !button.closest || !button.closest("dialog") || button.closest("dialog").querySelector(".tf, .ts")) return null;
  let at = button.parentElement;
  for (let up = 0; at && up < 3 && at.tagName !== "DIALOG"; up++, at = at.parentElement) {
    const boxes = [...at.querySelectorAll('input:not([type]), input[type="text"]')].filter(el => el.dataset.testify !== "off" && /^what happened/i.test(testifyFieldLabel(el)));
    if (boxes.length === 1) return { box: boxes[0], row: at };
    if (boxes.length > 1) return null;   // not clear which row the button adds
  }
  return null;
};

/** Keeps one dated row ("add an incident") as its own Testify note; the same words on the same day are kept once */
window.keepRowInTestify = async function keepRowInTestify(ref, text, day) {
  const words = String(text || "").trim();
  if (!ref || words.length < 12 || !window.Testify || window.IS_DEMO) return null;
  const on = /^\d{4}-\d{2}-\d{2}$/.test(day || "") ? day : "";
  if ((caseData.testify || []).some(n => n && n.ref === ref && n.text === words && String(n.at || "").slice(0, 10) === on)) return null;
  const out = await addTestifyNote({ text: words, ...(on ? { at: on } : {}) }, { ref });
  if (!out.note) return null;
  out.note.from = "window-row";
  saveCaseState();
  return out.note;
};

// A row added from a one-line What happened box (an entry, an incident, an event) is a note of its own, dated the
// row's day. Read before the window's own handler runs; kept only if the window took the row (the box was emptied
// or the window redrew).
document.addEventListener("click", e => {
  const button = e.target.closest && e.target.closest("button");
  const found = button && testifyRowBox(button);
  if (!found || !found.box.value.trim()) return;
  const { box, row } = found;
  const text = box.value;
  const day = (row.querySelector('input[type="date"]') || {}).value || "";
  const dialog = box.closest("dialog");
  const title = String((dialog.querySelector(".app-dialog-title") || {}).textContent || "").replace(/\s+/g, " ").trim();
  setTimeout(async () => {
    if (box.isConnected && box.value.trim() === text.trim()) return;   // the window didn't take it
    const note = await keepRowInTestify(`${title ? `${title}: ` : ""}What happened`, text, day);
    if (note && window.notify) notify(`${tr("Kept in Testify too")} (${note.id})`);
  }, 60);
}, true);
