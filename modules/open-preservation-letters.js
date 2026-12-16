// Preservation letters (#500): the window that drafts letters asking people to keep evidence, tracks when each was
// sent and answered, and logs sending in Correspondence. The logic is in preservation-letters.js.
const plEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Adds (no id) or edits a preservation letter */
window.savePreservationLetter = function savePreservationLetter(fields, id = null) {
  const out = id ? PreservationLetters.update(caseData, id, fields) : PreservationLetters.add(caseData, { ...PreservationLetters.dateRange(caseData), ...fields });
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** Marks a letter sent today (or on date) and logs it in Correspondence */
window.markPreservationLetterSent = function markPreservationLetterSent(id, date = plToday(), method) {
  const out = PreservationLetters.markSent(caseData, id, { date, method });
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** The letter in a new window, to print or copy */
window.printPreservationLetter = function printPreservationLetter(id) {
  const l = PreservationLetters.find(caseData, id);
  if (!l) return notify(`No preservation letter ${id}.`, "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the letter.", "error");
  const info = caseData.caseInfo || {};
  const from = (() => { try { return docSignerLines(getDocumentContext()); } catch { return []; } })();
  // docSignerLines gives HTML; the letter escapes its lines, so pass plain text
  const plain = h => { const d = document.createElement("div"); d.innerHTML = String(h || ""); return d.textContent.trim(); };
  const signer = (Array.isArray(from) ? from : String(from || "").split(/<br\s*\/?>|\n/)).map(plain).filter(Boolean);
  const body = PreservationLetters.letterHtml(caseData, l, { from: signer, caseName: info.caseName || [info.plaintiff, info.defendant].filter(Boolean).join(" v. "), caseNumber: info.caseNumber || "", today: plToday() });
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Preservation letter ${plEsc(l.id)}</title><style>
    body { font-family: Georgia, serif; font-size: 12pt; line-height: 1.5; margin: 1in; color: #111; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${body}</body></html>`);
  w.document.close();
};

window.openPreservationLetters = async function openPreservationLetters() {
  const wrap = document.createElement("div");
  wrap.className = "pvl";
  let editing = null;
  const form = (l) => {
    const ideas = PreservationLetters.suggestions(caseData);
    const range = PreservationLetters.dateRange(caseData);
    const v = l || { role: "party", ...range };
    return `<div class="pvl-form" role="group" aria-label="${l ? `Edit ${plEsc(l.id)}` : "New preservation letter"}">
      <div class="pvl-row">
        <label>To <input class="field-input" name="recipient" value="${plEsc(v.recipient || "")}" placeholder="The other party, a store, a phone company…"></label>
        <label>Who they are <select class="field-input" name="role">${Object.entries(PreservationLetters.ROLES).map(([k, t]) => `<option value="${k}"${v.role === k ? " selected" : ""}>${plEsc(t)}</option>`).join("")}</select></label>
      </div>
      <label>Address or email <textarea class="field-input" name="address" rows="2">${plEsc(v.address || "")}</textarea></label>
      ${l ? "" : `<fieldset class="pvl-cats"><legend>What to ask them to keep</legend>${PreservationLetters.CATEGORIES.map(c => {
        const hit = ideas.find(s => s.id === c.id);
        return `<label class="pvl-check"><input type="checkbox" name="cat" value="${c.id}"${hit ? " checked" : ""}> ${plEsc(c.label)}${hit ? ` <span class="muted">(in the chronology: ${plEsc(hit.from[0])})</span>` : ""}</label>`;
      }).join("")}</fieldset>`}
      ${l ? `<label>Items to keep, one per line <textarea class="field-input" name="items" rows="5">${plEsc(l.items.join("\n"))}</textarea></label>` : ""}
      <div class="pvl-row">
        <label>From <input class="field-input" type="date" name="dateFrom" value="${plEsc(v.dateFrom || "")}"></label>
        <label>To <input class="field-input" type="date" name="dateTo" value="${plEsc(v.dateTo || "")}"></label>
      </div>
      ${l ? `<div class="pvl-row">
        <label>Sent on <input class="field-input" type="date" name="sentOn" value="${plEsc(l.sentOn || "")}"></label>
        <label>How <select class="field-input" name="method"><option value=""></option>${PreservationLetters.METHODS.map(m => `<option${l.method === m ? " selected" : ""}>${plEsc(m)}</option>`).join("")}</select></label>
        <label>Reply on <input class="field-input" type="date" name="replyOn" value="${plEsc(l.replyOn || "")}"></label>
      </div>
      <label>What they said <textarea class="field-input" name="reply" rows="2">${plEsc(l.reply || "")}</textarea></label>` : ""}
      <div class="pvl-actions"><button type="button" class="btn btn-primary pvl-save">${l ? "Save changes" : "Add letter"}</button>${l ? `<button type="button" class="btn pvl-cancel">Cancel</button>` : ""}</div>
    </div>`;
  };
  const draw = () => {
    const list = PreservationLetters.list(caseData);
    wrap.innerHTML = `<p class="field-hint">Ask the other side, an insurer, or a store, employer or phone company to keep evidence before it's deleted or recorded over. Camera footage is often kept only for days, so send these early.</p>
      ${editing ? "" : `<details class="pvl-new"${list.length ? "" : " open"}><summary class="btn">New preservation letter</summary>${form(null)}</details>`}
      <ol class="pvl-list">${list.map(l => {
        if (editing === l.id) return `<li class="pvl-entry">${form(l)}</li>`;
        const st = PreservationLetters.status(l);
        return `<li class="pvl-entry" data-id="${plEsc(l.id)}">
          <div class="pvl-head"><strong>${plEsc(l.id)}</strong> ${plEsc(l.recipient)} <span class="pvl-badge pvl-${st.state}">${plEsc(st.text)}</span></div>
          <p class="pvl-meta">${plEsc(PreservationLetters.ROLES[l.role] || "")} · ${l.items.length} item${l.items.length === 1 ? "" : "s"}${l.dateFrom || l.dateTo ? ` · ${plEsc(l.dateFrom || "…")} to ${plEsc(l.dateTo || "now")}` : ""}</p>
          <div class="pvl-actions">
            <button type="button" class="btn btn-sm pvl-edit">Edit</button>
            <button type="button" class="btn btn-sm pvl-letter">Letter</button>
            ${l.sentOn ? "" : `<button type="button" class="btn btn-sm pvl-sent">Sent today</button>`}
            <button type="button" class="btn btn-sm pvl-remove" aria-label="Delete ${plEsc(l.id)}">Delete</button>
          </div>
        </li>`;
      }).join("") || `<li class="pvl-empty muted">No preservation letters yet.</li>`}</ol>
      <p class="field-hint">Sending marks the letter in Correspondence. This is information, not legal advice; a lawyer or your court's self-help center can tell you what your court expects.</p>`;
  };
  const fieldsOf = (box) => {
    const out = {};
    box.querySelectorAll("[name]").forEach(el => { if (el.name !== "cat") out[el.name] = el.value; });
    const cats = [...box.querySelectorAll('[name="cat"]:checked')].map(el => el.value);
    if (box.querySelector('[name="cat"]')) out.items = PreservationLetters.itemsFor(cats);
    return out;
  };
  wrap.addEventListener("click", ev => {
    const id = ev.target.closest(".pvl-entry")?.dataset.id;
    if (ev.target.closest(".pvl-save")) {
      const out = savePreservationLetter(fieldsOf(ev.target.closest(".pvl-form")), editing);
      if (out.error) return notify(out.error, "error");
      editing = null;
      return draw();
    }
    if (ev.target.closest(".pvl-cancel")) { editing = null; return draw(); }
    if (ev.target.closest(".pvl-edit")) { editing = id; return draw(); }
    if (ev.target.closest(".pvl-letter")) return printPreservationLetter(id);
    if (ev.target.closest(".pvl-sent")) { markPreservationLetterSent(id); return draw(); }
    if (ev.target.closest(".pvl-remove")) { PreservationLetters.remove(caseData, id); saveCaseState(); renderAll(); return draw(); }
  });
  draw();
  await openDialog({ title: "Preservation letters", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
