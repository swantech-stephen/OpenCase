// Function Module: Tax preparer errors or fraud (#1033). The preparer, returns, notices, documents (exhibits) and
// drafts. Logic in tax-preparer.js.
window.tprEsc = function tprEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a demand to the preparer ("demand"), an IRS complaint cover note ("irs") or a state complaint ("state") */
window.draftTaxPreparerDoc = function draftTaxPreparerDoc(which = "demand") {
  const T = TaxPreparer, t = T.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const map = { demand: ["Tax preparer demand", T.demandHtml], irs: ["IRS preparer complaint (Forms 14157, 14157-A)", T.irsHtml], state: ["Tax preparer complaint to the state", T.stateHtml] };
  if (!map[which]) return { error: "Document is demand, irs or state." };
  if (!t.returns.length) return { error: "Add a return first." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files returns, receipts, bank records, refund-transfer agreements and notices as exhibits tagged tax-preparer */
window.addTaxPreparerDocs = async function addTaxPreparerDocs(files) {
  const T = TaxPreparer;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, T.TAG); ex.taxPreparer = { at: new Date().toISOString() }; }
  T.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderTaxPreparer = function renderTaxPreparer(wrap) {
  const T = TaxPreparer, e = tprEsc, t = T.read(caseData), A = T.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const cash = c => (c ? (c / 100).toFixed(2) : "");
  const flag = (on, s) => (on ? ` <em class="tpr-near">${s}</em>` : "");
  const rf = (x, k, l, val, money) => `<label class="tpr-mini">${l}<input${money ? ' inputmode="decimal"' : ""} class="field-input" data-tpr-id="${e(x.id)}" data-tpr-field="${k}" value="${e(val)}"></label>`;
  const rc = (x, k, l) => `<label class="tpr-check"><input type="checkbox" data-tpr-id="${e(x.id)}" data-tpr-field="${k}"${x[k] ? " checked" : ""}> ${l}</label>`;
  wrap.innerHTML = `
    <div class="tpr-fields"><label class="tpr-mini">Preparer<input class="field-input" data-tpr-top="name" value="${e(t.name)}"></label><label class="tpr-mini">Business<input class="field-input" data-tpr-top="business" value="${e(t.business)}"></label>
      <label class="tpr-mini">PTIN (on the return)<input class="field-input" data-tpr-top="ptin" value="${e(t.ptin)}"></label><label class="tpr-check"><input type="checkbox" data-tpr-top="signed"${t.signed ? " checked" : ""}> Signed the return as preparer</label></div>
    <h4>Returns</h4>
    <ul class="tpr-list">${t.returns.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><div class="tpr-row"><span><strong>${e(x.id)}</strong> Tax year ${e(x.year)}${x.fee ? `, fee ${e(T.money(x.fee))}` : ""}${flag(r.diverted, "refund not to you")}${flag(r.feesTaken, "fees taken")}${flag(r.short, `${T.money(r.short)} short`)}${flag(r.falseItems, "items you didn't give")}</span>
        <button type="button" class="btn btn-sm" data-tpr-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="tpr-fields">${rf(x, "fee", "Fee $", cash(x.fee), 1)}${rf(x, "promised", "Refund told $", cash(x.promised), 1)}${rf(x, "received", "Refund received $", cash(x.received), 1)}
        <label class="tpr-mini">Refund went to<select class="field-input" data-tpr-id="${e(x.id)}" data-tpr-field="account">${opts(T.ACCOUNTS, x.account)}</select></label>${rf(x, "falseItems", "On the return but not from you", x.falseItems)}
        ${rc(x, "transfer", "Fees taken from the refund")}${rc(x, "agreed", "I signed for that")}</div></li>`; }).join("") || `<li class="tpr-empty">None yet.</li>`}</ul>
    <div class="tpr-add"><input class="field-input tpr-short" id="tprYear" inputmode="numeric" placeholder="Tax year" aria-label="Tax year"><input class="field-input tpr-short" id="tprFee" inputmode="decimal" placeholder="Fee $" aria-label="Fee"><button type="button" class="btn btn-sm" data-tpr-act="return">Add</button></div>
    <h4>IRS or state notices</h4>
    <ul class="tpr-list">${t.notices.map(x => { const n = A.notices.find(y => y.id === x.id); return `<li><div class="tpr-row"><span><strong>${e(x.id)}</strong> ${e(T.FROM[x.from])} ${e(x.form)}${x.respondBy ? `, respond by ${e(x.respondBy)}` : ""}${flag(n.near, "respond soon")}${flag(n.missed, "date passed")}</span>
        <span><label class="tpr-check"><input type="checkbox" data-tpr-notice="${e(x.id)}"${x.done ? " checked" : ""}> Answered</label> <button type="button" class="btn btn-sm" data-tpr-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></div></li>`; }).join("") || `<li class="tpr-empty">None yet.</li>`}</ul>
    <div class="tpr-add"><label class="tpr-mini">From<select class="field-input" id="tprFrom">${opts(T.FROM, "irs")}</select></label><input class="field-input tpr-short" id="tprForm" placeholder="Notice (CP2000)" aria-label="Notice number">
      <label class="tpr-mini">Respond by<input type="date" class="field-input" id="tprRespond"></label><button type="button" class="btn btn-sm" data-tpr-act="notice">Add</button></div>
    <div class="tpr-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the returns you got, receipts, bank statements, any refund-transfer agreement and the notices."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="tpr-files" aria-label="Tax preparer documents"></label></div>
    <div class="tpr-actions"><button type="button" class="btn btn-primary" data-tpr-doc="demand">Draft: demand to the preparer</button><button type="button" class="btn" data-tpr-doc="irs">Draft: IRS complaint</button><button type="button" class="btn" data-tpr-doc="state">Draft: state complaint</button></div>
    <div class="tpr-links"><button type="button" class="btn-link" data-tpr-open="irs">IRS notice</button><button type="button" class="btn-link" data-tpr-open="deadlines">Deadlines</button></div>
    <div class="tpr-warn">${T.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openTaxPreparer = async function openTaxPreparer() {
  const T = TaxPreparer, wrap = document.createElement("div");
  wrap.className = "tax-preparer";
  const draw = () => renderTaxPreparer(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target, val = x.type === "checkbox" ? x.checked : x.value;
    if (x.matches(".tpr-files")) { const n = await addTaxPreparerDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.tprTop) done(T.set(caseData, { [x.dataset.tprTop]: val }));
    else if (x.dataset.tprNotice) done(T.updateNotice(caseData, x.dataset.tprNotice, { done: x.checked }));
    else if (x.dataset.tprId) done(T.updateReturn(caseData, x.dataset.tprId, { [x.dataset.tprField]: val }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.tprAct) {
      const r = b.dataset.tprAct === "return" ? T.addReturn(caseData, { year: v("tprYear"), fee: v("tprFee") }) : T.addNotice(caseData, { from: v("tprFrom"), form: v("tprForm"), respondBy: v("tprRespond") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.tprDel) done(T.remove(caseData, b.dataset.tprDel));
    else if (b.dataset.tprDoc) { const r = draftTaxPreparerDoc(b.dataset.tprDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.tprOpen) { wrap.closest("dialog")?.close(); ({ irs: () => openIrsNotice?.(), deadlines: () => openDeadlines?.() })[b.dataset.tprOpen]?.(); }
  });
  await openDialog({ title: "Tax preparer problems", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
