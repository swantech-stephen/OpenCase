// Function Module: Overdraft and bank fees (#1019). The account, each fee with its flags, documents (exhibits) and
// drafts. Logic in overdraft-fees.js.
window.odfEsc = function odfEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a refund request ("refund"), a Regulation E error notice ("error") or a CFPB complaint ("cfpb") */
window.draftOverdraftFeesDoc = function draftOverdraftFeesDoc(which = "refund", ids = []) {
  const O = OverdraftFees, t = O.read(caseData), name = getDocumentContext?.().activeParty?.name || "", bank = t.bank || "bank";
  if (!t.fees.length) return { error: "Add the fees first." };
  const [title, html] = which === "refund" ? [`Fee refund request: ${bank}`, O.refundHtml(caseData, { ids, name })]
    : which === "error" ? [`Notice of error: ${bank}`, O.errorHtml(caseData, { ids, name })]
    : which === "cfpb" ? [`CFPB complaint: ${bank} fees`, O.cfpbHtml(caseData, { ids, name })] : [];
  if (!title) return { error: "Document is refund, error or cfpb." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files statements and the opt-in form as exhibits tagged overdraft-fees */
window.addOverdraftFeesDocs = async function addOverdraftFeesDocs(files) {
  const O = OverdraftFees;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const bank = O.read(caseData).bank;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, O.TAG); ex.overdraftFees = { bank, at: new Date().toISOString() }; }
  O.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderOverdraftFees = function renderOverdraftFees(wrap) {
  const O = OverdraftFees, e = odfEsc, t = O.read(caseData), A = O.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const repeatOf = id => A.repeat.some(g => g.includes(id)), manyOf = id => A.manyInDay.some(d => d.ids.includes(id));
  const f = (x, k, l, type) => `<label class="odf-mini">${l}<input${type === "date" ? ' type="date"' : ' inputmode="decimal"'} class="field-input" data-odf-id="${e(x.id)}" data-odf-field="${k}" value="${type === "money" ? (x[k] ? (x[k] / 100).toFixed(2) : "") : e(x[k])}"></label>`;
  const flag = (on, s) => (on ? ` <em class="odf-near">${s}</em>` : "");
  wrap.innerHTML = `
    <div class="odf-grid"><label>Bank<input class="field-input" data-odf="bank" value="${e(t.bank)}"></label><label>Account (last 4)<input class="field-input" data-odf="account" value="${e(t.account)}"></label>
      <label>Opted in to overdraft on debit card and ATM?<select class="field-input" data-odf="optIn">${opts(O.OPT_IN, t.optIn)}</select></label></div>
    ${t.fees.length ? `<p class="odf-total">Fees: <strong>${e(O.money(A.total))}</strong>, refunded ${e(O.money(A.refunded))}, still owed <strong>${e(O.money(A.owed))}</strong>; last 12 months ${e(O.money(A.lastYear))}</p>` : ""}
    <h4 class="odf-first">Fees</h4>
    <ul class="odf-list">${t.fees.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><div class="odf-row"><span><strong>${e(x.id)}</strong> ${e(x.date)} ${e(O.TYPES[x.type])} ${e(O.money(x.amount))}${x.merchant || x.txnAmount ? ` on ${e(O.CHANNELS[x.channel].charAt(0).toLowerCase() + O.CHANNELS[x.channel].slice(1))}${x.merchant ? ` to ${e(x.merchant)}` : ""}${x.txnAmount ? ` ${e(O.money(x.txnAmount))}` : ""}` : ""}${flag(A.noOptIn.includes(x.id), "no opt-in")}${flag(repeatOf(x.id), "repeat fee")}${flag(manyOf(x.id), "many in one day")}${flag(r.near, "60-day window closing")}${flag(r.overdue, "no answer")}${x.refunded >= x.amount ? ` <em class="odf-done">refunded</em>` : ""}</span><button type="button" class="btn btn-sm" data-odf-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="odf-fields">${f(x, "statementOn", "Statement date", "date")}${f(x, "disputedOn", "Disputed on", "date")}${f(x, "refunded", "Refunded ($)", "money")}</div></li>`; }).join("") || `<li class="odf-empty">None yet.</li>`}</ul>
    <div class="odf-add"><label class="odf-mini">Fee date<input type="date" class="field-input" id="odfDate"></label><input class="field-input odf-short" id="odfAmount" inputmode="decimal" placeholder="Fee $" aria-label="Fee amount">
      <label class="odf-mini">Type<select class="field-input" id="odfType">${opts(O.TYPES, "overdraft")}</select></label><label class="odf-mini">Paid by<select class="field-input" id="odfChannel">${opts(O.CHANNELS, "debit")}</select></label>
      <input class="field-input" id="odfMerchant" placeholder="Payee" aria-label="Payee"><input class="field-input odf-short" id="odfTxn" inputmode="decimal" placeholder="Payment $" aria-label="Payment amount">
      <label class="odf-mini">Statement date<input type="date" class="field-input" id="odfStatement"></label><button type="button" class="btn btn-sm" data-odf-act="fee">Add</button></div>
    <div class="odf-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the statements showing the fees and any overdraft opt-in form or notice."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="odf-files" aria-label="Bank fee documents"></label></div>
    <div class="odf-actions"><button type="button" class="btn btn-primary" data-odf-doc="refund">Draft: refund request</button><button type="button" class="btn${A.near.length ? " btn-primary" : ""}" data-odf-doc="error">Draft: error notice</button><button type="button" class="btn${A.overdue.length ? " btn-primary" : ""}" data-odf-doc="cfpb">Draft: CFPB complaint</button></div>
    <div class="odf-links"><button type="button" class="btn-link" data-odf-open="freeze">Bank froze or closed my account</button><button type="button" class="btn-link" data-odf-open="deadlines">Deadlines</button></div>
    <div class="odf-warn">${O.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openOverdraftFees = async function openOverdraftFees() {
  const O = OverdraftFees, wrap = document.createElement("div");
  wrap.className = "overdraft-fees";
  const draw = () => renderOverdraftFees(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".odf-files")) { const n = await addOverdraftFeesDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.odfId) done(O.updateFee(caseData, x.dataset.odfId, { [x.dataset.odfField]: x.value }));
    else if (x.dataset.odf) done(O.set(caseData, { [x.dataset.odf]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.odfAct === "fee") done(O.addFee(caseData, { date: v("odfDate"), amount: v("odfAmount"), type: v("odfType"), channel: v("odfChannel"), merchant: v("odfMerchant"), txnAmount: v("odfTxn"), statementOn: v("odfStatement") }));
    else if (b.dataset.odfDel) done(O.removeFee(caseData, b.dataset.odfDel));
    else if (b.dataset.odfDoc) { const r = draftOverdraftFeesDoc(b.dataset.odfDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.odfOpen) { wrap.closest("dialog")?.close(); ({ freeze: () => openBankFreeze?.(), deadlines: () => openDeadlines?.() })[b.dataset.odfOpen]?.(); }
  });
  await openDialog({ title: "Overdraft and bank fees", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
