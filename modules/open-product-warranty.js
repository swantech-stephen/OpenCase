// Function Module: Defective product or warranty (#863). The product, the purchase, the warranty, repair requests,
// safety, dates and drafts. Logic in product-warranty.js.
window.pwyEsc = function pwyEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the notice of breach ("notice"), the demand ("demand") or the small claims statement ("small") */
window.draftProductWarrantyDoc = function draftProductWarrantyDoc(which = "notice") {
  const P = ProductWarranty;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "notice" ? ["letter", "Notice of defect and breach of warranty", P.noticeHtml(caseData, { name })]
    : which === "demand" ? ["letter", "Demand letter: defective product", P.demandHtml(caseData, { name })]
    : which === "small" ? ["complaint", "Small claims statement: defective product", P.smallClaimsHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is notice, demand or small." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderProductWarranty = function renderProductWarranty(wrap) {
  const P = ProductWarranty, e = pwyEsc, t = P.read(caseData), d = P.dates(caseData);
  const val = k => k === "price" ? (t.price ? (t.price / 100).toFixed(2) : "") : t[k] || "";
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "number" ? ' type="number" min="0"' : ""} class="field-input" data-pwy="${k}" value="${e(val(k))}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-pwy="${k}"><option value="">—</option>${Object.entries(map).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const chk = (k, label) => `<label class="pwy-check"><input type="checkbox" data-pwy="${k}"${t[k] ? " checked" : ""}> ${label}</label>`;
  const written = t.warrantyKind === "full" || t.warrantyKind === "limited";
  wrap.innerHTML = `
    ${d.limitBy ? `<p class="pwy-due">Usual time limit for a warranty claim: ${e(d.limitBy)}</p>` : ""}
    <div class="pwy-grid">
      ${inp("product", "Product")}${inp("model", "Model")}${inp("serial", "Serial number")}
      ${inp("seller", "Seller")}${inp("maker", "Maker")}${inp("price", "Price ($)")}
      ${inp("boughtOn", "Bought on", "date")}${inp("deliveredOn", "Delivered on", "date")}${sel("paidWith", "Paid with", P.PAID)}
      ${sel("warrantyKind", "Warranty", P.WARRANTY)}${written ? inp("warrantyMonths", "Warranty length (months)", "number") : ""}${inp("failedOn", "Stopped working on", "date")}</div>
    <label class="pwy-wide">What's wrong with it <textarea class="field-input" rows="2" data-pwy="problem">${e(t.problem)}</textarea></label>
    <div class="pwy-checks">${chk("unsafe", "It's unsafe (fire, shock, injury risk)")}${chk("injured", "Someone was hurt or other property was damaged")}${chk("recallChecked", "I checked for a recall")}</div>
    <h4>Repair requests</h4>
    <ul class="pwy-list">${t.repairs.map(x => `<li><span><strong>${e(x.date || "No date")}</strong> · ${e(P.WHO[x.who])}: ${e(x.asked)}${x.answer ? ` → ${e(x.answer)}` : ""}</span><button type="button" class="btn btn-sm" data-pwy-remove="${e(x.id)}" aria-label="Remove request ${e(x.date)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet. Add each call, chat, email or visit asking for a fix.</li>'}</ul>
    <div class="pwy-add">
      <input type="date" class="field-input" data-new="date" aria-label="Date">
      <select class="field-input" data-new="who" aria-label="Asked whom">${Object.entries(P.WHO).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select>
      <input class="field-input" data-new="asked" placeholder="What you asked for" aria-label="What you asked for">
      <input class="field-input" data-new="answer" placeholder="Their answer" aria-label="Their answer">
      <button type="button" class="btn" data-pwy-add>Add request</button></div>
    <h4>Getting it resolved</h4>
    <div class="pwy-grid">
      ${sel("want", "What you want", P.WANT)}${inp("noticeSentOn", "Written notice sent", "date")}${inp("demandSentOn", "Demand sent", "date")}${inp("demandDays", "Days to answer", "number")}${sel("status", "Status", P.STATUS)}</div>
    <ul class="pwy-dates">${d.warrantyEnds ? `<li><span>Written warranty ends</span> <strong>${e(d.warrantyEnds)}</strong></li>` : ""}${d.demandAnswerBy ? `<li><span>Answer due</span> <strong>${e(d.demandAnswerBy)}</strong></li>` : ""}</ul>
    <div class="pwy-actions">
      <button type="button" class="btn btn-primary" data-pwy-doc="notice">Draft: notice of defect</button>
      <button type="button" class="btn" data-pwy-doc="demand">Draft: demand letter</button>
      <button type="button" class="btn" data-pwy-doc="small">Draft: small claims statement</button>
      <button type="button" class="btn-link" data-pwy-open="card">Card charge dispute</button>
      <button type="button" class="btn-link" data-pwy-open="small">Small claims</button>
    </div>
    <div class="pwy-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openProductWarranty = async function openProductWarranty() {
  const P = ProductWarranty, wrap = document.createElement("div");
  wrap.className = "product-warranty";
  const draw = () => renderProductWarranty(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.pwy) done(P.set(caseData, { [x.dataset.pwy]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.pwyDoc) { const r = draftProductWarrantyDoc(b.dataset.pwyDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("pwyAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".pwy-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(P.addRepair(caseData, f)); }
    else if (b.dataset.pwyRemove) done(P.removeRepair(caseData, b.dataset.pwyRemove));
    else if (b.dataset.pwyOpen) { wrap.closest("dialog")?.close(); b.dataset.pwyOpen === "card" ? openBillingDispute?.() : openSmallClaims?.(); }
  });
  await openDialog({ title: "Defective product or warranty", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
