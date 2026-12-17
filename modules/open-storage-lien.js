// Function Module: Storage unit lien sale (#914). The facility, the unit, the sale date, the notices, the charges and
// drafts. Logic in storage-lien.js.
window.stgEsc = function stgEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the dispute ("dispute"), the request to postpone ("postpone") or the request for personal papers ("papers") */
window.draftStorageLienDoc = function draftStorageLienDoc(which = "dispute") {
  const S = StorageLien;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "dispute" ? ["Dispute of storage unit charges", S.disputeHtml(caseData, { name })]
    : which === "postpone" ? ["Request to postpone the storage unit sale", S.postponeHtml(caseData, { name })]
    : which === "papers" ? ["Request for personal papers and photos from the storage unit", S.papersHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is dispute, postpone or papers." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderStorageLien = function renderStorageLien(wrap) {
  const S = StorageLien, e = stgEsc, t = S.read(caseData), s = S.totals(caseData), d = S.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-stg="${k}" value="${e(type === "num" ? (t[k] ? (t[k] / 100).toFixed(2) : "") : t[k])}"></label>`;
  wrap.innerHTML = `
    <h4 class="stg-first">The unit</h4>
    <div class="stg-grid">${inp("facility", "Facility")}${inp("address", "Facility address")}${inp("unit", "Unit number")}${inp("state", "State (two letters)")}
      ${inp("rent", "Monthly rent ($)", "num")}${inp("claimed", "Amount they say I owe ($)", "num")}${inp("paidThrough", "Paid through", "date")}${inp("saleOn", "Sale date", "date")}
      <label class="stg-check"><input type="checkbox" data-stg="military"${t.military ? " checked" : ""}> I'm on active duty in the military (or was in the last 90 days)</label>
      ${inp("disputeSentOn", "Dispute sent", "date")}</div>
    <div class="stg-info">${t.saleOn ? `<div class="stg-sale${d.daysToSale !== null && d.daysToSale <= 7 ? " stg-soon" : ""}">${d.daysToSale >= 0 ? `Sale on <strong>${e(t.saleOn)}</strong> · ${d.daysToSale} day${d.daysToSale === 1 ? "" : "s"} away · pay by <strong>${e(d.payBy)}</strong> to stop it` : `The sale date ${e(t.saleOn)} has passed`}</div>` : ""}
      ${s.listed ? `<div class="stg-totals"><span>Listed <strong>${e(S.money(s.listed))}</strong></span><span>I agree <strong>${e(S.money(s.agreed))}</strong></span>${s.disputed ? `<span>Disputed <strong>${e(S.money(s.disputed))}</strong></span>` : ""}</div>` : ""}</div>
    <h4>Charges they claim</h4>
    ${t.charges.length ? `<table class="stg-lines"><thead><tr><th>Charge</th><th>Amount</th><th>I agree</th><th></th></tr></thead><tbody>${t.charges.map(x => `<tr class="${x.agree ? "" : "stg-disputed"}"><td>${e(x.desc)}</td><td class="stg-amt">${e(S.money(x.amount))}</td><td>${x.agree ? "Yes" : "No"}</td><td><button type="button" class="btn btn-sm" data-stg-remove="${e(x.id)}" aria-label="Remove ${e(x.desc)}">Remove</button></td></tr>`).join("")}</tbody></table>` : ""}
    <div class="stg-add stg-add-charge">
      <input class="field-input" data-charge="desc" placeholder="Rent for a month, late fee, lock fee, ad fee" aria-label="Charge">
      <input class="field-input" data-charge="amount" inputmode="decimal" placeholder="Amount ($)" aria-label="Amount">
      <label class="stg-check"><input type="checkbox" data-charge="agree"> I agree I owe this</label>
      <button type="button" class="btn" data-stg-add-charge>Add charge</button></div>
    <h4>Notices received</h4>
    ${t.notices.length ? `<ul class="stg-list">${t.notices.map(x => `<li>${e(x.date)} · ${e(S.HOW[x.how])}${x.said ? ` · ${e(x.said)}` : ""} <button type="button" class="btn btn-sm" data-stg-remove="${e(x.id)}" aria-label="Remove notice on ${e(x.date)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="stg-add stg-add-notice">
      <input type="date" class="field-input" data-new="date" aria-label="Notice date">
      <select class="field-input" data-new="how" aria-label="How it came">${Object.entries(S.HOW).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-new="said" placeholder="What it said" aria-label="What it said">
      <button type="button" class="btn" data-stg-add-notice>Add notice</button></div>
    <div class="stg-actions">
      <button type="button" class="btn btn-primary" data-stg-doc="dispute">Draft: dispute the charges</button>
      <button type="button" class="btn" data-stg-doc="postpone">Draft: ask to postpone the sale</button>
      <button type="button" class="btn" data-stg-doc="papers">Draft: ask for personal papers</button></div>
    <div class="stg-links">
      <button type="button" class="btn-link" data-stg-open="scra">Military protections</button>
      <button type="button" class="btn-link" data-stg-open="smallclaims">Small claims</button></div>
    <div class="stg-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openStorageLien = async function openStorageLien() {
  const S = StorageLien, wrap = document.createElement("div");
  wrap.className = "storage-lien";
  const draw = () => renderStorageLien(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderStorageLien(fresh);
    ["stg-info", "stg-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  // Keep what's typed as it's typed, so a redraw from another field never drops it
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.stg && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") S.set(caseData, { [x.dataset.stg]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.stg) done(S.set(caseData, { [x.dataset.stg]: x.type === "checkbox" ? x.checked : x.value }), x.type === "checkbox");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("stgAddCharge" in b.dataset) { const f = {}; wrap.querySelectorAll(".stg-add-charge [data-charge]").forEach(i => { f[i.dataset.charge] = i.type === "checkbox" ? i.checked : i.value; }); done(S.addCharge(caseData, f)); }
    else if ("stgAddNotice" in b.dataset) { const f = {}; wrap.querySelectorAll(".stg-add-notice [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(S.addNotice(caseData, f)); }
    else if (b.dataset.stgRemove) done(S.remove(caseData, b.dataset.stgRemove));
    else if (b.dataset.stgDoc) { const r = draftStorageLienDoc(b.dataset.stgDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.stgOpen) { wrap.closest("dialog")?.close(); ({ scra: () => openScra?.(), smallclaims: () => openSmallClaims?.() })[b.dataset.stgOpen]?.(); }
  });
  await openDialog({ title: "Storage unit lien sale", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
