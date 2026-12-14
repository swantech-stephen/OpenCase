// Incident journal (issue #313): the window that lists, adds, edits, filters and prints journal entries, and turns
// an entry into a chronology fact. Entries also arrive from the phone page (open-phone-upload.js). The logic is in
// incident-journal.js; this file hashes entries (SHA-256 in the browser) and draws the window.

const ijEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.journalExhibitUid = ex => (ex.uid || (ex.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`));

/** SHA-256 of a journal entry's contents (null where the browser can't hash: plain http other than localhost) */
window.journalEntryHash = async function journalEntryHash(entry) {
  if (!window.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(IncidentJournal.canonical(entry)));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
};

/** An exhibit's current label ("Exhibit 4") from the uid a journal entry keeps */
window.journalExhibitLabel = function journalExhibitLabel(uid) {
  const ex = CaseDocs.exhibits(caseData).find(x => x.uid === uid);
  return ex ? ex.id : "";
};

/** Adds an entry and fingerprints it. fields: { text, at, where, who, exhibits: [uid] }. Returns { entry } or { error }. */
window.addJournalEntry = async function addJournalEntry(fields, opts = {}) {
  const out = IncidentJournal.add(caseData, fields, opts);
  if (out.entry) { out.entry.sha256 = (await journalEntryHash(out.entry)) || ""; saveCaseState(); }
  return out;
};

/** Edits an entry, keeping the earlier version, and fingerprints it again */
window.editJournalEntry = async function editJournalEntry(id, fields) {
  const out = IncidentJournal.edit(caseData, id, fields);
  if (out.entry && !out.unchanged) { out.entry.sha256 = (await journalEntryHash(out.entry)) || ""; saveCaseState(); }
  return out;
};

/** Adds an entry to the chronology as a fact, citing its attachments; once only */
window.journalToChronology = function journalToChronology(id) {
  const entry = IncidentJournal.find(caseData, id);
  if (!entry) return { error: `No journal entry ${id}.` };
  caseData.timeline = caseData.timeline || [];
  const existing = caseData.timeline.findIndex(e => e && e.journal === entry.id);
  if (existing >= 0) return { error: `Journal ${entry.id} is already in the chronology.`, index: existing };
  const ev = IncidentJournal.toEvent(entry, journalExhibitLabel);
  caseData.timeline.push({ ...ev, status: "Pending", response: "", servedBy: PartySide.normalizeSide("", PartySide.defaultSide("timeline", caseData.partyRole, "manual")) });
  saveCaseState();
  renderAll();
  return { index: caseData.timeline.length - 1, event: ev.event };
};

/** The printable log of the entries shown, in a new window */
window.printIncidentJournal = function printIncidentJournal(filters = {}) {
  const entries = IncidentJournal.filter(caseData, filters);
  const w = window.open("", "_blank");
  if (!w) { notify("Allow pop-ups to print the journal.", "error"); return; }
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Incident journal</title><style>
    body { font-family: Georgia, serif; margin: 0.6in; color: #111; } h1 { font-size: 20px; margin: 0 0 4px; }
    table { border-collapse: collapse; width: 100%; font-size: 12px; } th, td { border: 1px solid #999; padding: 6px; vertical-align: top; text-align: left; }
    .journal-hash { font-family: monospace; font-size: 10px; } @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${IncidentJournal.logHtml(caseData, entries, { ...filters, labelOf: journalExhibitLabel })}</body></html>`);
  w.document.close();
};

window.openIncidentJournal = async function openIncidentJournal() {
  const wrap = document.createElement("div");
  wrap.className = "ij";
  const f = { from: "", to: "", person: "" };
  let editing = null;
  const exhibits = () => CaseDocs.exhibits(caseData);
  const form = e => `<div class="ij-form" role="group" aria-label="${e ? `Edit ${ijEsc(e.id)}` : "New entry"}">
      <label>What happened <textarea class="field-input" name="text" rows="4" required>${ijEsc(e?.text)}</textarea></label>
      <div class="ij-row">
        <label>When <input class="field-input" type="datetime-local" name="at" value="${ijEsc(e?.at || "")}"></label>
        <label>Where <input class="field-input" name="where" value="${ijEsc(e?.where)}"></label>
        <label>Who was there <input class="field-input" name="who" value="${ijEsc((e?.who || []).join(", "))}" placeholder="Names, separated by commas"></label>
      </div>
      <label>Attached evidence <select class="field-input" name="exhibits" multiple size="3">${exhibits().map(x => `<option value="${ijEsc(journalExhibitUid(x))}"${(e?.exhibits || []).includes(x.uid) ? " selected" : ""}>${ijEsc(x.id)}${x.userDescription ? `: ${ijEsc(String(x.userDescription).slice(0, 50))}` : ""}</option>`).join("")}</select></label>
      <div class="ij-actions"><button type="button" class="btn btn-primary ij-save">${e ? "Save changes" : "Add entry"}</button>${e ? `<button type="button" class="btn ij-cancel">Cancel</button>` : ""}</div>
    </div>`;
  const draw = async () => {
    const entries = IncidentJournal.filter(caseData, f).reverse();
    const checks = await Promise.all(entries.map(async e => IncidentJournal.check(e, await journalEntryHash(e))));
    const inChron = new Set((caseData.timeline || []).map(t => t && t.journal).filter(Boolean));
    wrap.innerHTML = `<p class="field-hint">A dated record of what happens as it happens. Each entry is time-stamped and fingerprinted when saved; editing one keeps the earlier version, so changes are visible.</p>
      ${editing ? "" : `<details class="ij-new"${IncidentJournal.list(caseData).length ? "" : " open"}><summary class="btn">New entry</summary>${form(null)}</details>`}
      <div class="ij-filters">
        <label>From <input class="field-input" type="date" name="from" value="${f.from}"></label>
        <label>To <input class="field-input" type="date" name="to" value="${f.to}"></label>
        <label>Person <input class="field-input" name="person" value="${ijEsc(f.person)}"></label>
        <button type="button" class="btn ij-print">Print the log</button>
      </div>
      <ol class="ij-list">${entries.map((e, i) => editing === e.id ? `<li class="ij-entry">${form(e)}</li>` : `<li class="ij-entry" data-id="${ijEsc(e.id)}">
        <div class="ij-head"><strong>${ijEsc(e.id)}</strong> <span>${ijEsc(String(e.at).replace("T", " "))}</span>${e.where ? ` <span>· ${ijEsc(e.where)}</span>` : ""}<span class="ij-badge ij-${checks[i].state}" title="${ijEsc(checks[i].text)}">${checks[i].state === "ok" ? "Unchanged" : checks[i].state === "edited" ? "Edited" : "Changed!"}</span>${e.source === "phone" ? `<span class="ij-badge">From phone</span>` : ""}</div>
        <p class="ij-text">${ijEsc(e.text).replace(/\n/g, "<br>")}</p>
        ${(e.who || []).length ? `<p class="ij-meta">Present: ${ijEsc(e.who.join(", "))}</p>` : ""}
        ${(e.exhibits || []).length ? `<p class="ij-meta">Attached: ${e.exhibits.map(u => ijEsc(journalExhibitLabel(u) || "(removed)")).join(", ")}</p>` : ""}
        <div class="ij-actions"><button type="button" class="btn btn-sm ij-edit">Edit</button>${inChron.has(e.id) ? `<span class="ij-meta">In the chronology</span>` : `<button type="button" class="btn btn-sm ij-chron">Add to chronology</button>`}</div>
      </li>`).join("") || `<li class="ij-empty">No entries${f.from || f.to || f.person ? " match these filters" : " yet"}.</li>`}</ol>`;
  };
  const save = async box => {
    const val = n => box.querySelector(`[name=${n}]`).value;
    const fields = { text: val("text"), at: val("at"), where: val("where"), who: val("who"), exhibits: [...box.querySelector("[name=exhibits]").selectedOptions].map(o => o.value) };
    const out = editing ? await editJournalEntry(editing, fields) : await addJournalEntry(fields);
    if (out.error) return notify(out.error, "error");
    editing = null;
    await draw();
  };
  wrap.addEventListener("change", ev => { if (ev.target.closest(".ij-filters")) { f[ev.target.name] = ev.target.value; draw(); } });
  wrap.addEventListener("click", async ev => {
    const id = ev.target.closest(".ij-entry")?.dataset.id;
    if (ev.target.closest(".ij-save")) return save(ev.target.closest(".ij-form"));
    if (ev.target.closest(".ij-print")) return printIncidentJournal(f);
    if (ev.target.closest(".ij-cancel")) { editing = null; return draw(); }
    if (ev.target.closest(".ij-edit")) { editing = id; return draw(); }
    if (ev.target.closest(".ij-chron")) {
      const out = journalToChronology(id);
      notify(out.error || `Added journal ${id} to the chronology.`, out.error ? "error" : "info");
      return draw();
    }
  });
  await draw();
  await openDialog({ title: "Incident journal", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
