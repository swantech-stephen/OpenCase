// Function Module: Grain and livestock marketing (#1099). Contracts, deliveries with scale tickets, settlements, storage,
// what's left to deliver and what's owed; short-payment and grading letters. Logic in farm-marketing.js.
window.mkEsc = function mkEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the short-payment letter for a contract ("payment") or a grading dispute for a delivery ("grading", opts.delivery) */
window.draftFarmMarketingDoc = function draftFarmMarketingDoc(id, which = "payment", opts = {}) {
  const M = FarmMarketing, t = M.read(caseData), c = t.contracts.find(x => x.id === id); if (!c) return { error: `No contract ${id}.` };
  const name = getDocumentContext?.().activeParty?.name || "";
  let title, html;
  if (which === "payment") { title = `Payment due: ${c.buyer} ${c.commodity}`; html = M.shortPaymentHtml(caseData, id, { name }); }
  else if (which === "grading") { const d = t.deliveries.find(x => x.id === opts.delivery && x.contractId === id); if (!d) return { error: "Pick the load (delivery) to dispute." }; title = `Grading dispute: ${c.buyer} ${d.on || d.id}`; html = M.gradingHtml(caseData, d.id, { name }); }
  else return { error: "Document is payment or grading." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.addFarmMarketingDocs = async function addFarmMarketingDocs(files) {
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, FarmMarketing.TAG);
  saveCaseState(); renderAll();
  return added.length;
};

window.renderFarmMarketing = function renderFarmMarketing(wrap, pick) {
  const M = FarmMarketing, e = mkEsc, t = M.read(caseData), A = M.analysis(caseData), c = t.contracts.find(x => x.id === pick);
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  const docs = CaseDocs.exhibits(caseData).filter(ex => (ex.tags || []).includes(M.TAG));
  let editor = "";
  if (c) {
    const a = A[c.id], u = M.UNITS[c.unit];
    const f = (k, l, type = "text") => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "num" ? 'inputmode="decimal"' : ""} class="field-input" data-mkc="${k}" value="${e(k === "price" ? (c.price ? (c.price / 100).toFixed(2) : "") : c[k] || "")}"></label>`;
    editor = `<div class="mk-editor">
      <div class="mk-grid">${f("buyer", "Buyer")}${f("commodity", "Commodity")}<label>Kind <select class="field-input" data-mkc="kind">${opts(M.KINDS, c.kind)}</select></label>${f("number", "Contract number")}
        ${f("quantity", "Quantity", "num")}<label>Unit <select class="field-input" data-mkc="unit">${opts(M.UNITS, c.unit)}</select></label>${f("price", "Price per unit ($)", "num")}${f("basis", "Basis or pricing terms")}
        ${f("deliverFrom", "Deliver from", "date")}${f("deliverTo", "Deliver by", "date")}</div>
      <p class="mk-summary">Delivered <strong>${e(a.delivered.toLocaleString())}</strong> of ${e(c.quantity.toLocaleString())} ${e(u)} · ${e(a.remaining.toLocaleString())} left${a.value ? ` · worth ${e(M.money(a.value))}` : ""} · paid ${e(M.money(a.paid))}${a.discounts ? ` · discounts ${e(M.money(a.discounts))}` : ""}</p>
      <h4>Loads delivered</h4>
      <ul class="mk-list">${t.deliveries.filter(d => d.contractId === c.id).map(d => `<li><span>${d.on ? `<strong>${e(d.on)}</strong> · ` : ""}${e(d.quantity.toLocaleString())} ${e(u)}${d.ticket ? ` · ticket ${e(d.ticket)}` : ""}${d.moisture ? ` · ${e(d.moisture)} moisture` : ""}${d.grade ? ` · ${e(d.grade)}` : ""}</span><button type="button" class="btn btn-sm" data-mk-grade="${e(d.id)}">Dispute grade</button><button type="button" class="btn btn-sm" data-mk-del="${e(d.id)}" aria-label="Remove load ${e(d.id)}">Remove</button></li>`).join("") || `<li class="mk-empty">None yet.</li>`}</ul>
      <div class="mk-add"><input type="date" class="field-input" id="mkDOn" aria-label="Delivered on"><input class="field-input" id="mkDQty" inputmode="decimal" placeholder="Net quantity" aria-label="Quantity delivered"><input class="field-input" id="mkDTicket" placeholder="Ticket no." aria-label="Scale ticket"><input class="field-input" id="mkDMoist" placeholder="Moisture" aria-label="Moisture"><button type="button" class="btn btn-sm" data-mk-act="delivery">Add load</button></div>
      <h4>Settlements</h4>
      <ul class="mk-list">${t.settlements.filter(s => s.contractId === c.id).map(s => `<li class="${a.unpaid.includes(s.id) ? "mk-flagged" : ""}"><span>${s.on ? `<strong>${e(s.on)}</strong> · ` : ""}${e(M.money(s.gross))}${s.discounts ? ` − ${e(M.money(s.discounts))}` : ""} = ${e(M.money(s.gross - s.discounts))}${s.paidOn ? ` · paid ${e(s.paidOn)}` : ""}</span>${s.paidOn ? "" : `<button type="button" class="btn btn-sm" data-mk-paid="${e(s.id)}">Mark paid</button>`}<button type="button" class="btn btn-sm" data-mk-del="${e(s.id)}" aria-label="Remove settlement ${e(s.id)}">Remove</button></li>`).join("") || `<li class="mk-empty">None yet.</li>`}</ul>
      <div class="mk-add"><input type="date" class="field-input" id="mkSOn" aria-label="Settlement date"><input class="field-input" id="mkSGross" inputmode="decimal" placeholder="Gross ($)" aria-label="Settlement gross"><input class="field-input" id="mkSDisc" inputmode="decimal" placeholder="Discounts ($)" aria-label="Settlement discounts"><button type="button" class="btn btn-sm" data-mk-act="settlement">Add settlement</button></div>
      <div class="mk-actions"><button type="button" class="btn btn-primary" data-mk-act="payment">Draft: ask for payment</button><button type="button" class="btn btn-sm" data-mk-del="${e(c.id)}">Remove contract</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <h4>Contracts</h4>
    <ul class="mk-list">${t.contracts.map(x => `<li class="${x.id === pick ? "mk-picked" : ""}${A[x.id].late ? " mk-flagged" : ""}"><button type="button" class="btn-link" data-mk-pick="${e(x.id)}">${e(x.buyer)} · ${e(x.commodity)}</button><span>${e(A[x.id].remaining.toLocaleString())} ${e(M.UNITS[x.unit])} left${x.deliverTo ? ` · by ${e(x.deliverTo)}` : ""}</span></li>`).join("") || `<li class="mk-empty">None yet.</li>`}</ul>
    <div class="mk-add"><input class="field-input" id="mkBuyer" placeholder="Buyer" aria-label="Buyer"><input class="field-input" id="mkCommodity" placeholder="Corn" aria-label="Commodity"><input class="field-input" id="mkQty" inputmode="decimal" placeholder="Quantity" aria-label="Contract quantity"><button type="button" class="btn btn-sm" data-mk-act="contract">Add contract</button></div>
    ${editor}
    <h4>Storage</h4>
    <ul class="mk-list">${t.storage.map(b => `<li><span><strong>${e(b.where)}</strong> · ${e(b.quantity.toLocaleString())} ${e(M.UNITS[b.unit])} ${e(b.commodity)}${b.receipt ? ` · receipt ${e(b.receipt)}` : ""}</span><button type="button" class="btn btn-sm" data-mk-del="${e(b.id)}" aria-label="Remove storage ${e(b.where)}">Remove</button></li>`).join("") || `<li class="mk-empty">None yet.</li>`}</ul>
    <div class="mk-add"><input class="field-input" id="mkBWhere" placeholder="Bin 3, or the elevator" aria-label="Stored where"><input class="field-input" id="mkBQty" inputmode="decimal" placeholder="Quantity" aria-label="Stored quantity"><input class="field-input" id="mkBWhat" placeholder="Commodity" aria-label="Stored commodity"><button type="button" class="btn btn-sm" data-mk-act="storage">Add storage</button></div>
    <div class="mk-docs"><span>${docs.length ? `<strong>Documents: ${docs.map(d => e(d.id)).join(", ")}</strong>` : "Add contracts, scale tickets, settlement sheets and warehouse receipts."}</span><label class="btn btn-sm">Add documents<input type="file" multiple hidden class="mk-files" aria-label="Marketing documents"></label></div>
    <div class="mk-warn">${M.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openFarmMarketing = async function openFarmMarketing() {
  const M = FarmMarketing, wrap = document.createElement("div");
  wrap.className = "farm-marketing";
  let pick = M.read(caseData).contracts[0]?.id || "";
  const draw = () => renderFarmMarketing(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".mk-files")) { const n = await addFarmMarketingDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.mkc) done(M.updateContract(caseData, pick, { [x.dataset.mkc]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value, act = b.dataset.mkAct;
    if (act === "contract") { const r = M.addContract(caseData, { buyer: v("mkBuyer"), commodity: v("mkCommodity"), quantity: v("mkQty") }); if (r.contract) pick = r.contract.id; done(r); }
    else if (act === "delivery") done(M.addDelivery(caseData, pick, { on: v("mkDOn"), quantity: v("mkDQty"), ticket: v("mkDTicket"), moisture: v("mkDMoist") }));
    else if (act === "settlement") done(M.addSettlement(caseData, pick, { on: v("mkSOn"), gross: v("mkSGross"), discounts: v("mkSDisc") }));
    else if (act === "storage") done(M.addStorage(caseData, { where: v("mkBWhere"), quantity: v("mkBQty"), commodity: v("mkBWhat") }));
    else if (act === "payment" || b.dataset.mkGrade) { const r = draftFarmMarketingDoc(pick, act === "payment" ? "payment" : "grading", { delivery: b.dataset.mkGrade }); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.mkPaid) done(M.updateSettlement(caseData, b.dataset.mkPaid, { paidOn: new Date().toISOString().slice(0, 10) }));
    else if (b.dataset.mkPick) { pick = b.dataset.mkPick; draw(); }
    else if (b.dataset.mkDel) { if (done(M.remove(caseData, b.dataset.mkDel)) && b.dataset.mkDel === pick) { pick = M.read(caseData).contracts[0]?.id || ""; draw(); } }
  });
  await openDialog({ title: "Grain and livestock sales", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
