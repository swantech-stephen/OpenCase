// Function Module: Will or estate dispute as an heir (#1039). The estate, the will, notice and the time to contest,
// inventory and accounting, concerns, documents (exhibits) and drafts. Logic in estate-dispute.js.
window.esdEsc = function esdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a records request ("records"), an accounting demand ("accounting") or an objection outline ("objection") */
window.draftEstateDisputeDoc = function draftEstateDisputeDoc(which = "records") {
  const E = EstateDispute, name = getDocumentContext?.().activeParty?.name || "";
  const map = { records: ["Request for the will, inventory and accounting", E.recordsHtml], accounting: ["Demand for an estate accounting", E.accountingHtml], objection: ["Outline: estate objection or claim", E.objectionHtml] };
  if (!map[which]) return { error: "Document is records, accounting or objection." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the will, probate notice, inventory, accountings, medical records and letters as exhibits tagged estate-dispute */
window.addEstateDisputeDocs = async function addEstateDisputeDocs(files) {
  const E = EstateDispute;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, E.TAG); ex.estateDispute = { at: new Date().toISOString() }; }
  E.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderEstateDispute = function renderEstateDispute(wrap) {
  const E = EstateDispute, e = esdEsc, s = E.read(caseData), A = E.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const f = (k, l, type = "text") => `<label class="esd-mini">${l}<input${type === "date" ? ' type="date"' : ""}${type === "num" ? ' inputmode="numeric"' : ""} class="field-input" data-esd-field="${k}" value="${e(k === "contestDays" ? s.contestDays || "" : s[k])}"></label>`;
  const c = (k, l) => `<label class="esd-check"><input type="checkbox" data-esd-field="${k}"${s[k] ? " checked" : ""}> ${l}</label>`;
  const flag = (on, x) => (on ? ` <em class="esd-near">${x}</em>` : "");
  wrap.innerHTML = `
    <div class="esd-fields">${f("decedent", "Person who died")}${f("diedOn", "Date of death", "date")}${f("county", "County")}${f("court", "Probate court")}${f("caseNumber", "Case number")}${f("executor", "Executor or administrator")}</div>
    <h4>The will${flag(A.lateSigned, "signed near death")}</h4>
    <div class="esd-fields">${f("willDated", "Will dated", "date")}${f("share", "What it leaves you")}${c("laterWill", "I think there's a later will or change")}</div>
    <h4>Time to contest or claim${flag(A.contestNear, `ends ${e(A.contestBy)}`)}${flag(A.contestPassed, "time may have passed")}${flag(A.noRule, "enter your state's days")}</h4>
    <div class="esd-fields">${f("noticeOn", "Notice received", "date")}${f("contestDays", "Days to contest or claim (state rule)", "num")}</div>
    <h4>Inventory and accounting${flag(A.inventoryLate, "inventory overdue")}${flag(A.accountingLate, "accounting overdue")}</h4>
    <div class="esd-fields">${f("inventoryDue", "Inventory due", "date")}${c("inventoryFiled", "Inventory filed")}${f("accountingDue", "Accounting due", "date")}${c("accountingFiled", "Accounting filed")}</div>
    <h4>Concerns</h4>
    <ul class="esd-list">${s.concerns.map(x => `<li><div class="esd-row"><span><strong>${e(x.id)}</strong> ${e(E.KINDS[x.kind])}: ${e(x.note)}</span>
      <button type="button" class="btn btn-sm" data-esd-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="esd-empty">None yet.</li>`}</ul>
    <div class="esd-add"><label class="esd-mini">Kind<select class="field-input" id="esdKind">${opts(E.KINDS, "influence")}</select></label>
      <input class="field-input" id="esdNote" placeholder="What happened" aria-label="What happened"><button type="button" class="btn btn-sm" data-esd-act="concern">Add</button></div>
    <div class="esd-docs"><span>${s.docs.length ? `<strong>Documents: ${s.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the will, the probate notice, the inventory, accountings, medical records and letters."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="esd-files" aria-label="Estate documents"></label></div>
    <div class="esd-actions"><button type="button" class="btn btn-primary" data-esd-doc="records">Draft: ask for the will and records</button><button type="button" class="btn" data-esd-doc="accounting">Draft: demand an accounting</button><button type="button" class="btn" data-esd-doc="objection">Draft: objection outline</button></div>
    <div class="esd-links"><button type="button" class="btn-link" data-esd-open="small">Small estate</button><button type="button" class="btn-link" data-esd-open="deadlines">Deadlines</button></div>
    <div class="esd-warn">${E.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openEstateDispute = async function openEstateDispute() {
  const E = EstateDispute, wrap = document.createElement("div");
  wrap.className = "estate-dispute";
  const draw = () => renderEstateDispute(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".esd-files")) { const n = await addEstateDisputeDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.esdField) done(E.set(caseData, { [x.dataset.esdField]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.esdAct) {
      const r = E.addConcern(caseData, { kind: v("esdKind"), note: v("esdNote") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.esdDel) done(E.removeConcern(caseData, b.dataset.esdDel));
    else if (b.dataset.esdDoc) { const r = draftEstateDisputeDoc(b.dataset.esdDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.esdOpen) { wrap.closest("dialog")?.close(); ({ small: () => openSmallEstate?.(), deadlines: () => openDeadlines?.() })[b.dataset.esdOpen]?.(); }
  });
  await openDialog({ title: "Will or estate dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
