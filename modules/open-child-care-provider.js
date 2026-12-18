// Function Module: Child care provider dispute (#1035). The provider and contract, weekly charges, incidents,
// documents (exhibits) and drafts. Logic in child-care-provider.js.
window.ccpEsc = function ccpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a demand for money back ("demand"), a records request ("records") or a licensing complaint ("complaint") */
window.draftChildCareDoc = function draftChildCareDoc(which = "demand") {
  const C = ChildCareProvider, t = C.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const map = { demand: ["Child care demand", C.demandHtml], records: ["Child care records request", C.recordsHtml], complaint: ["Child care licensing complaint", C.complaintHtml] };
  if (!map[which]) return { error: "Document is demand, records or complaint." };
  if (!t.name) return { error: "Enter the provider first." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the contract, invoices, receipts, messages, incident reports and photos as exhibits tagged child-care */
window.addChildCareDocs = async function addChildCareDocs(files) {
  const C = ChildCareProvider;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, C.TAG); ex.childCareProvider = { at: new Date().toISOString() }; }
  C.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderChildCareProvider = function renderChildCareProvider(wrap) {
  const C = ChildCareProvider, e = ccpEsc, t = C.read(caseData), A = C.analysis(caseData);
  const cash = c => (c ? (c / 100).toFixed(2) : "");
  const f = (k, l, type = "text") => `<label class="ccp-mini">${l}<input${type === "date" ? ' type="date"' : ""}${type === "money" || type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-ccp-field="${k}" value="${e(type === "money" ? cash(t[k]) : type === "num" ? t[k] || "" : t[k])}"></label>`;
  const chk = (x, k, l) => `<label class="ccp-check"><input type="checkbox" data-ccp-id="${e(x.id)}" data-ccp-flag="${k}"${x[k] ? " checked" : ""}> ${l}</label>`;
  wrap.innerHTML = `
    <div class="ccp-fields">${f("name", "Provider")}${f("license", "License number")}${f("agency", "Licensing agency")}${f("startOn", "Started", "date")}${f("rate", "Weekly rate $", "money")}${f("noticeDays", "Days' notice to withdraw", "num")}
      ${f("deposit", "Deposit $", "money")}${f("depositBack", "Deposit returned $", "money")}${f("withdrewOn", "I gave notice on", "date")}${f("lastDay", "Last day", "date")}${f("droppedOn", "Provider dropped us on", "date")}${f("droppedNotice", "Days' notice they gave", "num")}${f("demandOn", "Demand sent on", "date")}</div>
    ${A.kept || A.overcharge ? `<p class="ccp-total">Owed back: <strong>${e(C.money(A.kept + A.overcharge))}</strong></p>` : ""}
    <h4>Weekly charges</h4>
    <ul class="ccp-list">${t.charges.map(x => `<li><div class="ccp-row"><span><strong>${e(x.id)}</strong> week of ${e(x.weekOf)}: ${e(C.money(x.amount))}${A.after.includes(x.id) ? ` <em class="ccp-near">after notice</em>` : ""}</span>
      <span>${chk(x, "paid", "Paid")} <button type="button" class="btn btn-sm" data-ccp-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></div></li>`).join("") || `<li class="ccp-empty">None yet.</li>`}</ul>
    <div class="ccp-add"><label class="ccp-mini">Week of<input type="date" class="field-input" id="ccpWeek"></label><input class="field-input ccp-short" id="ccpAmount" inputmode="decimal" placeholder="Billed $" aria-label="Billed"><button type="button" class="btn btn-sm" data-ccp-act="charge">Add</button></div>
    <h4>Incidents</h4>
    <ul class="ccp-list">${t.incidents.map(x => `<li><div class="ccp-row"><span><strong>${e(x.id)}</strong> ${e(x.date)}: ${e(x.what)}${A.noReport.includes(x.id) ? ` <em class="ccp-near">no written report</em>` : ""}</span>
      <span>${chk(x, "injured", "Hurt")} ${chk(x, "report", "Got a written report")} <button type="button" class="btn btn-sm" data-ccp-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></div></li>`).join("") || `<li class="ccp-empty">None yet.</li>`}</ul>
    <div class="ccp-add"><label class="ccp-mini">Date<input type="date" class="field-input" id="ccpIncDate"></label><input class="field-input" id="ccpWhat" placeholder="What happened" aria-label="What happened"><button type="button" class="btn btn-sm" data-ccp-act="incident">Add</button></div>
    <div class="ccp-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the contract, invoices, receipts, messages, incident reports and photos."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="ccp-files" aria-label="Child care documents"></label></div>
    <div class="ccp-actions"><button type="button" class="btn btn-primary" data-ccp-doc="demand">Draft: demand for money back</button><button type="button" class="btn" data-ccp-doc="records">Draft: records request</button><button type="button" class="btn" data-ccp-doc="complaint">Draft: licensing complaint</button></div>
    <div class="ccp-links"><button type="button" class="btn-link" data-ccp-open="small">Small claims</button><button type="button" class="btn-link" data-ccp-open="deadlines">Deadlines</button></div>
    <div class="ccp-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openChildCareProvider = async function openChildCareProvider() {
  const C = ChildCareProvider, wrap = document.createElement("div");
  wrap.className = "child-care-provider";
  const draw = () => renderChildCareProvider(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".ccp-files")) { const n = await addChildCareDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.ccpFlag) done(C.updateItem(caseData, x.dataset.ccpId, { [x.dataset.ccpFlag]: x.checked }));
    else if (x.dataset.ccpField) done(C.set(caseData, { [x.dataset.ccpField]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ccpAct) {
      const r = b.dataset.ccpAct === "charge" ? C.addCharge(caseData, { weekOf: v("ccpWeek"), amount: v("ccpAmount") }) : C.addIncident(caseData, { date: v("ccpIncDate"), what: v("ccpWhat") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.ccpDel) done(C.remove(caseData, b.dataset.ccpDel));
    else if (b.dataset.ccpDoc) { const r = draftChildCareDoc(b.dataset.ccpDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.ccpOpen) { wrap.closest("dialog")?.close(); ({ small: () => openSmallClaims?.(), deadlines: () => openDeadlines?.() })[b.dataset.ccpOpen]?.(); }
  });
  await openDialog({ title: "Child care provider dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
