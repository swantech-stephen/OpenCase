// Function Module: Landlord entry and privacy (#1011). The notice rule, each entry with its flags, documents (exhibits)
// and drafts. Logic in landlord-entry.js.
window.lneEsc = function lneEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a letter asking for proper notice ("notice"), the entry log ("log") or a housing office complaint ("housing") */
window.draftLandlordEntryDoc = function draftLandlordEntryDoc(which = "notice") {
  const L = LandlordEntry, t = L.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.landlord || "landlord";
  const [title, html] = which === "notice" ? [`Request for notice before entry: ${who}`, L.noticeHtml(caseData, { name })]
    : which === "log" ? [`Log of landlord entries: ${t.address || who}`, L.logHtml(caseData, { name })]
    : which === "housing" ? [`Housing office complaint: ${who} entering without notice`, L.housingHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is notice, log or housing." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the lease, entry notices, texts, photos and video as exhibits tagged landlord-entry */
window.addLandlordEntryDocs = async function addLandlordEntryDocs(files) {
  const L = LandlordEntry;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const landlord = L.read(caseData).landlord;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, L.TAG); ex.landlordEntry = { landlord, at: new Date().toISOString() }; }
  L.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderLandlordEntry = function renderLandlordEntry(wrap) {
  const L = LandlordEntry, e = lneEsc, t = L.read(caseData), A = L.analysis(caseData);
  const txt = (k, l) => `<label>${l} <input class="field-input" data-lne="${k}" value="${e(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-lne="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  wrap.innerHTML = `
    <h4 class="lne-first">The rental</h4>
    <div class="lne-grid">${txt("landlord", "Landlord")}${txt("address", "Address")}${txt("state", "State")}<label>Notice required (hours) <input class="field-input" inputmode="numeric" data-lne="noticeHours" value="${t.noticeHours}"></label>
      ${d("complainedOn", "Last complaint or repair request")}${d("letterOn", "Asked for notice on")}</div>
    ${t.entries.length ? `<p class="lne-total"><strong>${A.short.length}</strong> of ${t.entries.length} entries without enough notice${A.odd.length ? `, <strong>${A.odd.length}</strong> at odd hours` : ""}${A.after.length ? `, <strong>${A.after.length}</strong> after your complaint` : ""}</p>` : ""}
    <h4>Entries</h4>
    <ul class="lne-list">${t.entries.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><span><strong>${e(x.id)}</strong> ${e(x.date)}${x.time ? ` ${e(x.time)}` : ""}: ${e(L.REASONS[x.reason])}${x.who ? `, ${e(x.who)}` : ""}; ${r.hours == null ? "no notice" : `${r.hours} hours' notice`}; ${e(L.PERMISSION[x.permission])}${x.what ? `. ${e(x.what)}` : ""}${r.short ? ` <em class="lne-near">short notice</em>` : ""}${r.odd ? ` <em class="lne-near">odd hour</em>` : ""}${r.after && r.flagged ? ` <em class="lne-near">after complaint</em>` : ""}</span><button type="button" class="btn btn-sm" data-lne-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`; }).join("") || `<li class="lne-empty">None yet.</li>`}</ul>
    <div class="lne-add"><label class="lne-mini">Date<input type="date" class="field-input" id="lneDate"></label><label class="lne-mini">Time<input type="time" class="field-input" id="lneTime"></label><label class="lne-mini">Told on<input type="datetime-local" class="field-input" id="lneNoticeAt"></label>
      <select class="field-input lne-short" id="lneHow" aria-label="How you were told">${opts(L.HOW, "none")}</select><select class="field-input lne-short" id="lneReason" aria-label="Reason given">${opts(L.REASONS, "none")}</select><select class="field-input lne-short" id="lnePermission" aria-label="Your permission">${opts(L.PERMISSION, "no")}</select>
      <input class="field-input" id="lneWho" placeholder="Who came in" aria-label="Who came in"><input class="field-input" id="lneWhat" placeholder="What happened" aria-label="What happened"><button type="button" class="btn btn-sm" data-lne-act="entry">Add</button></div>
    <div class="lne-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the lease, any entry notices, texts, photos and camera video."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="lne-files" aria-label="Landlord entry documents"></label></div>
    <div class="lne-actions"><button type="button" class="btn${t.letterOn ? "" : " btn-primary"}" data-lne-doc="notice">Draft: ask for proper notice</button><button type="button" class="btn" data-lne-doc="log">Draft: entry log</button><button type="button" class="btn${t.letterOn && A.short.length ? " btn-primary" : ""}" data-lne-doc="housing">Draft: housing office complaint</button></div>
    <div class="lne-links"><button type="button" class="btn-link" data-lne-open="repairs">Repairs</button><button type="button" class="btn-link" data-lne-open="journal">Incident journal</button><button type="button" class="btn-link" data-lne-open="deadlines">Deadlines</button></div>
    <div class="lne-warn">${L.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openLandlordEntry = async function openLandlordEntry() {
  const L = LandlordEntry, wrap = document.createElement("div");
  wrap.className = "landlord-entry";
  const draw = () => renderLandlordEntry(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".lne-files")) { const n = await addLandlordEntryDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.lne) done(L.set(caseData, { [x.dataset.lne]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.lneAct === "entry") done(L.addEntry(caseData, { date: v("lneDate"), time: v("lneTime"), noticeAt: v("lneNoticeAt").slice(0, 16), noticeHow: v("lneHow"), reason: v("lneReason"), permission: v("lnePermission"), who: v("lneWho"), what: v("lneWhat") }));
    else if (b.dataset.lneDel) done(L.removeEntry(caseData, b.dataset.lneDel));
    else if (b.dataset.lneDoc) { const r = draftLandlordEntryDoc(b.dataset.lneDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.lneOpen) { wrap.closest("dialog")?.close(); ({ repairs: () => openTenantRepairs?.(), journal: () => openIncidentJournal?.(), deadlines: () => openDeadlines?.() })[b.dataset.lneOpen]?.(); }
  });
  await openDialog({ title: "Landlord entry and privacy", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
