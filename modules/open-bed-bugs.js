// Function Module: Bed bugs (#1063). The place, the notice, inspections and treatments, bites, belongings thrown away
// or cleaned, charges, documents (exhibits) and drafts. Logic in bed-bugs.js.
window.bbEsc = function bbEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a notice demanding treatment ("notice"), a demand for reimbursement ("reimburse") or an agency complaint ("complaint") */
window.draftBedBugsDoc = function draftBedBugsDoc(which = "notice") {
  const B = BedBugs, t = B.read(caseData), name = getDocumentContext?.().activeParty?.name || "", where = t.where || (t.place === "hotel" ? "hotel" : "rental");
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "notice" ? [`Bed bug notice: ${where}`, B.noticeHtml(caseData, { name })]
    : which === "reimburse" ? [`Bed bug reimbursement demand: ${where}`, B.reimbursementHtml(caseData, { name, label })]
    : which === "complaint" ? [`Bed bug complaint: ${where}`, B.complaintHtml(caseData)] : [];
  if (!title) return { error: "Document is notice, reimburse or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files photos, the notice, treatment reports and receipts as exhibits tagged bed-bugs */
window.addBedBugsDocs = async function addBedBugsDocs(files) {
  const B = BedBugs;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, B.TAG); ex.bedBugs = { at: new Date().toISOString() }; }
  B.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderBedBugs = function renderBedBugs(wrap) {
  const B = BedBugs, e = bbEsc, t = B.read(caseData), A = B.analysis(caseData), hotel = t.place === "hotel";
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-bb="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-bb="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-bb="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-bb="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  const opts = (map, v) => Object.entries(map).map(([k, x]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(x)}</option>`).join("");
  const del = id => `<button type="button" class="btn btn-sm" data-bb-del="${e(id)}" aria-label="Remove ${e(id)}">Remove</button>`;
  wrap.innerHTML = `
    <h4 class="bb-first">Where</h4>
    <div class="bb-grid">${sel("place", "Place", B.PLACES)}${txt("where", hotel ? "Hotel" : "Address", hotel ? "Bayview Inn" : "12 Oak St")}${txt("unit", hotel ? "Room" : "Unit")}${txt("owner", hotel ? "Manager or company" : "Landlord or manager")}
      ${hotel ? d("stayFrom", "Stay from") + d("stayTo", "Stay to") : ""}${d("foundOn", "Bugs found on")}${txt("city", "City")}${txt("state", "State", "IL")}</div>
    <h4>Telling them</h4>
    <div class="bb-grid">${d("noticeOn", hotel ? "Told the hotel on" : "Written notice on")}${sel("noticeHow", "How", B.HOW)}${hotel ? "" : `<label>Days to answer <input class="field-input" inputmode="numeric" data-bb="answerDays" value="${t.answerDays}"></label>`}</div>
    ${!hotel && A.answerBy ? `<p class="bb-note">${A.treatedAfterNotice ? "They've inspected or treated since your notice." : `Answer due by <strong>${e(A.answerBy)}</strong>.`}</p>` : ""}
    <h4>Inspections and treatments</h4>
    <ul class="bb-list">${t.treatments.map(x => `<li class="${x.professional ? "" : "bb-flagged"}"><span>${x.on ? `<strong>${e(x.on)}</strong> · ` : ""}${e(x.company || "Treatment")}${x.professional ? "" : " · <em>not a licensed company</em>"}${x.followUpOn ? ` · follow-up ${e(x.followUpOn)}` : ""}</span>
      <span class="bb-row-actions"><select class="field-input" data-bb-tr="${e(x.id)}" aria-label="Result of ${e(x.id)}">${opts(B.RESULTS, x.result)}</select>${del(x.id)}</span></li>`).join("") || `<li class="bb-empty">None yet.</li>`}</ul>
    <div class="bb-add"><input type="date" class="field-input" id="bbTrOn" aria-label="Treatment date"><input class="field-input" id="bbTrCo" placeholder="Pest control company" aria-label="Company"><label class="bb-check"><input type="checkbox" id="bbTrPro" checked> Licensed company</label><label class="bb-mini">Follow-up <input type="date" class="field-input" id="bbTrFollow" aria-label="Follow-up date"></label><button type="button" class="btn btn-sm" data-bb-act="treatment">Add</button></div>
    <h4>Bites and losses</h4>
    <div class="bb-grid"><label class="bb-wide">Bites <input class="field-input" data-bb="bites" value="${e(t.bites)}" placeholder="Rows of bites on arms and back"></label>${amt("medicalCost", "Medical costs ($)")}${hotel ? amt("charges", "Room charges ($)") : ""}</div>
    <ul class="bb-list">${t.items.map(x => `<li><span>${e(x.what)} · ${e(B.ACTIONS[x.action].toLowerCase())}${x.cost ? ` · ${e(B.money(x.cost))}` : ""}</span>${del(x.id)}</li>`).join("") || `<li class="bb-empty">No belongings listed.</li>`}</ul>
    <div class="bb-add"><input class="field-input" id="bbItem" placeholder="Mattress" aria-label="Belonging"><select class="field-input" id="bbAction" aria-label="Thrown away or cleaned">${opts(B.ACTIONS, "thrown")}</select><input class="field-input" inputmode="decimal" id="bbCost" placeholder="Cost ($)" aria-label="Cost"><button type="button" class="btn btn-sm" data-bb-act="item">Add item</button></div>
    ${A.total ? `<p class="bb-total">Losses: <strong>${e(B.money(A.total))}</strong></p>` : ""}
    <div class="bb-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add dated photos, your notice, treatment reports and receipts."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="bb-files" aria-label="Bed bug documents"></label></div>
    <div class="bb-actions"><button type="button" class="btn btn-primary" data-bb-doc="notice">Draft: ${hotel ? "notice to the hotel" : "notice demanding treatment"}</button><button type="button" class="btn" data-bb-doc="reimburse">Draft: reimbursement demand</button><button type="button" class="btn" data-bb-doc="complaint">Draft: ${hotel ? "health department" : "housing department"} complaint</button></div>
    <div class="bb-links">${hotel ? "" : `<button type="button" class="btn-link" data-bb-open="repairs">Repairs and habitability</button>`}<button type="button" class="btn-link" data-bb-open="small">Small claims</button><button type="button" class="btn-link" data-bb-open="deadlines">Deadlines</button></div>
    <div class="bb-warn">${B.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openBedBugs = async function openBedBugs() {
  const B = BedBugs, wrap = document.createElement("div");
  wrap.className = "bed-bugs";
  const draw = () => renderBedBugs(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`);
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".bb-files")) { const n = await addBedBugsDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.bbTr) done(B.updateTreatment(caseData, x.dataset.bbTr, { result: x.value }));
    else if (x.dataset.bb) done(B.set(caseData, { [x.dataset.bb]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.bbAct === "treatment") done(B.addTreatment(caseData, { on: v("bbTrOn").value, company: v("bbTrCo").value, professional: v("bbTrPro").checked, followUpOn: v("bbTrFollow").value }));
    else if (b.dataset.bbAct === "item") done(B.addItem(caseData, { what: v("bbItem").value, action: v("bbAction").value, cost: v("bbCost").value }));
    else if (b.dataset.bbDel) done(B.remove(caseData, b.dataset.bbDel));
    else if (b.dataset.bbDoc) { const r = draftBedBugsDoc(b.dataset.bbDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.bbOpen) { wrap.closest("dialog")?.close(); ({ repairs: () => openTenantRepairs?.(), small: () => openSmallClaims?.(), deadlines: () => openDeadlines?.() })[b.dataset.bbOpen]?.(); }
  });
  await openDialog({ title: "Bed bugs", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
