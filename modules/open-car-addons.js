// Function Module: Car add-on refunds (#1002). The deal, why it ended, each add-on with its refund estimate and what
// was paid, documents (exhibits) and drafts. Logic in car-addons.js.
window.cadEsc = function cadEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a cancellation and refund request ("cancel"), a follow-up ("followup") or an attorney general complaint ("ag") */
window.draftCarAddonsDoc = function draftCarAddonsDoc(which = "cancel") {
  const C = CarAddons, t = C.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.dealer || "dealer";
  const [title, html] = which === "cancel" ? [`Add-on cancellation and refund: ${who}`, C.cancelHtml(caseData, { name })]
    : which === "followup" ? [`Add-on refunds follow-up: ${who}`, C.followupHtml(caseData, { name })]
    : which === "ag" ? [`Attorney general complaint: ${who} add-ons`, C.agHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is cancel, followup or ag." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the buyer's order, the installment contract, each add-on contract and the payoff letter as exhibits tagged car-addons */
window.addCarAddonsDocs = async function addCarAddonsDocs(files) {
  const C = CarAddons;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const dealer = C.read(caseData).dealer;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, C.TAG); ex.carAddons = { dealer, at: new Date().toISOString() }; }
  C.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderCarAddons = function renderCarAddons(wrap) {
  const C = CarAddons, e = cadEsc, t = C.read(caseData), A = C.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-cad="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-cad="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  wrap.innerHTML = `
    <h4 class="cad-first">The deal</h4>
    <div class="cad-grid">${txt("dealer", "Dealer")}${txt("lender", "Lender")}${txt("car", "Car", "2022 Honda Civic")}${txt("state", "State")}${d("boughtOn", "Bought on")}
      <label>How it ended <select class="field-input" data-cad="endReason"><option value="">Choose</option>${opts(C.ENDS, t.endReason)}</select></label>${d("endedOn", "Ended on")}${d("requestedOn", "Refund asked for")}
      <label>Wait (days) <input class="field-input" inputmode="numeric" data-cad="waitDays" value="${t.waitDays}"></label></div>
    ${A.due ? `<p class="cad-total">Estimated refunds <strong>${e(C.money(A.due))}</strong>${A.refunded ? `; paid ${e(C.money(A.refunded))}, still due <strong>${e(C.money(A.short))}</strong>` : ""}</p>` : ""}
    <h4>Add-ons</h4>
    <ul class="cad-list">${t.addons.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><div class="cad-row"><span><strong>${e(x.id)}</strong> ${e(x.name || C.KINDS[x.kind])}: ${e(C.money(x.price))}${x.months ? `, ${x.months} months` : ""}${x.fee ? `, fee ${e(C.money(x.fee))}` : ""}${x.agreed === "no" ? ` <em class="cad-near">not agreed to</em>` : ""}<br><span class="cad-basis">${r.due ? `Refund about <strong>${e(C.money(r.due))}</strong> (${e(r.basis)})` : e(r.basis)}</span></span><button type="button" class="btn btn-sm" data-cad-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="cad-paid"><label>Refunded ($) <input class="field-input" inputmode="decimal" data-cad-id="${e(x.id)}" data-cad-field="refunded" value="${x.refunded ? (x.refunded / 100).toFixed(2) : ""}"></label><label>On <input type="date" class="field-input" data-cad-id="${e(x.id)}" data-cad-field="refundedOn" value="${e(x.refundedOn)}"></label></div></li>`; }).join("") || `<li class="cad-empty">None yet.</li>`}</ul>
    <div class="cad-add"><select class="field-input" id="cadKind" aria-label="Kind of add-on">${opts(C.KINDS, "service")}</select><input class="field-input" id="cadName" placeholder="Name on the contract" aria-label="Product name">
      <input class="field-input cad-short" id="cadPrice" inputmode="decimal" placeholder="Price $" aria-label="Price"><input class="field-input cad-short" id="cadMonths" inputmode="numeric" placeholder="Term (months)" aria-label="Term in months"><input class="field-input cad-short" id="cadFee" inputmode="decimal" placeholder="Cancel fee $" aria-label="Cancellation fee">
      <select class="field-input cad-short" id="cadAgreed" aria-label="Agreed to it">${opts(C.AGREED, "unsure")}</select><button type="button" class="btn btn-sm" data-cad-act="addon">Add</button></div>
    <div class="cad-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the buyer's order, the installment contract, each add-on contract and the payoff or trade-in papers."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="cad-files" aria-label="Car add-on documents"></label></div>
    <div class="cad-actions"><button type="button" class="btn${A.overdue ? "" : " btn-primary"}" data-cad-doc="cancel">Draft: cancel and refund</button>${t.requestedOn ? `<button type="button" class="btn${A.overdue ? " btn-primary" : ""}" data-cad-doc="followup">Draft: follow-up</button>` : ""}<button type="button" class="btn" data-cad-doc="ag">Draft: attorney general complaint</button></div>
    <div class="cad-links"><button type="button" class="btn-link" data-cad-open="dealer">Car dealer problem</button><button type="button" class="btn-link" data-cad-open="repo">Repossession</button><button type="button" class="btn-link" data-cad-open="deadlines">Deadlines</button></div>
    <div class="cad-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCarAddons = async function openCarAddons() {
  const C = CarAddons, wrap = document.createElement("div");
  wrap.className = "car-addons";
  const draw = () => renderCarAddons(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".cad-files")) { const n = await addCarAddonsDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.cadId) done(C.updateAddon(caseData, x.dataset.cadId, { [x.dataset.cadField]: x.value }));
    else if (x.dataset.cad) done(C.set(caseData, { [x.dataset.cad]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.cadAct === "addon") done(C.addAddon(caseData, { kind: v("cadKind"), name: v("cadName"), price: v("cadPrice"), months: v("cadMonths"), fee: v("cadFee"), agreed: v("cadAgreed") }));
    else if (b.dataset.cadDel) done(C.removeAddon(caseData, b.dataset.cadDel));
    else if (b.dataset.cadDoc) { const r = draftCarAddonsDoc(b.dataset.cadDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.cadOpen) { wrap.closest("dialog")?.close(); ({ dealer: () => openCarDealer?.(), repo: () => openRepossession?.(), deadlines: () => openDeadlines?.() })[b.dataset.cadOpen]?.(); }
  });
  await openDialog({ title: "Car add-on refunds", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
