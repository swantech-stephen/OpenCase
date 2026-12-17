// Function Module: A contractor or supplier put a lien on my home (#923). The lien, the state's clock, payments and
// lien waivers, and drafts. Logic in home-lien.js.
window.hlnEsc = function hlnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the demand to release the lien ("release") or the request to the contractor for lien waivers ("waivers") */
window.draftHomeLienDoc = function draftHomeLienDoc(which = "release") {
  const H = HomeLien;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "release" ? ["Demand to release the lien on my home", H.releaseHtml(caseData, { name })]
    : which === "waivers" ? ["Request for lien waivers from my contractor", H.waiverHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is release or waivers." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderHomeLien = function renderHomeLien(wrap) {
  const H = HomeLien, e = hlnEsc, t = H.read(caseData), d = H.dates(caseData), P = H.payments(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-hln="${k}" value="${e(k === "amount" ? (t.amount ? (t.amount / 100).toFixed(2) : "") : type === "int" ? (t[k] || "") : t[k])}"></label>`;
  wrap.innerHTML = `
    <h4 class="hln-first">The lien</h4>
    <div class="hln-grid">${inp("claimant", "Who filed it")}
      <label>They are <select class="field-input" data-hln="role">${Object.entries(H.ROLES).map(([k, v]) => `<option value="${k}"${t.role === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      ${inp("address", "Property address")}${inp("amount", "Amount claimed ($)", "num")}${inp("state", "State (two letters)")}
      ${inp("lastWorkOn", "Last day of work or materials", "date")}${inp("recordedOn", "Lien recorded", "date")}${inp("suedOn", "They sued to enforce it", "date")}${inp("releaseAskedOn", "I asked for a release", "date")}
      <label>Preliminary notice to me? <select class="field-input" data-hln="prelimNotice"><option value="">Not sure</option><option value="yes"${t.prelimNotice === "yes" ? " selected" : ""}>Yes, I got one</option><option value="no"${t.prelimNotice === "no" ? " selected" : ""}>No</option></select></label>
      <label class="hln-check"><input type="checkbox" data-hln="singleFamily"${t.singleFamily ? " checked" : ""}> Single-family home</label></div>
    <details class="hln-custom"${H.STATES[t.state] ? "" : " open"}><summary>My state's numbers (if not built in)</summary>
      <div class="hln-grid">${inp("recordDays", "Days to record after last work", "int")}${inp("enforceDays", "Days to sue after recording", "int")}</div></details>
    <div class="hln-info">${d.recordBy || d.enforceBy ? `<ul class="hln-dates">${d.recordBy ? `<li><span>Last day to record</span><strong${t.recordedOn && t.recordedOn > d.recordBy ? ' class="hln-late"' : ""}>${e(d.recordBy)}</strong></li>` : ""}${d.enforceBy ? `<li><span>Last day for them to sue</span><strong>${e(d.enforceBy)}</strong></li>` : ""}${d.source && d.source !== "entered" ? `<li><span>From</span><span>${e(d.source)}</span></li>` : ""}</ul>` : ""}</div>
    <h4>What I've paid</h4>
    ${t.payments.length ? `<table class="hln-lines"><thead><tr><th>Date</th><th>To</th><th>Amount</th><th>Waiver</th><th></th></tr></thead><tbody>${t.payments.map(x => `<tr><td>${e(x.date)}</td><td>${e(x.to)}</td><td class="hln-amt">${e(H.money(x.amount))}</td><td>${e(x.waiver === "none" ? "None" : x.waiver === "conditional" ? "Conditional" : "Unconditional")}</td><td><button type="button" class="btn btn-sm" data-hln-remove="${e(x.id)}" aria-label="Remove payment on ${e(x.date)}">Remove</button></td></tr>`).join("")}</tbody></table><p class="hln-total">Paid <strong>${e(H.money(P.paid))}</strong>${P.waived ? ` · covered by unconditional waivers <strong>${e(H.money(P.waived))}</strong>` : ""}</p>` : ""}
    <div class="hln-add">
      <input type="date" class="field-input" data-pay="date" aria-label="Payment date">
      <input class="field-input" data-pay="to" placeholder="Paid to" aria-label="Paid to">
      <input class="field-input" data-pay="amount" inputmode="decimal" placeholder="Amount ($)" aria-label="Payment amount">
      <select class="field-input" data-pay="waiver" aria-label="Lien waiver">${Object.entries(H.WAIVERS).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <button type="button" class="btn" data-hln-add-pay>Add payment</button></div>
    <div class="hln-actions">
      <button type="button" class="btn btn-primary" data-hln-doc="release">Draft: demand to release the lien</button>
      <button type="button" class="btn" data-hln-doc="waivers">Draft: ask my contractor for lien waivers</button></div>
    <div class="hln-links">
      <button type="button" class="btn-link" data-hln-open="contractor">Contractor or home repair</button>
      <button type="button" class="btn-link" data-hln-open="smallclaims">Small claims</button></div>
    <div class="hln-warn">${H.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openHomeLien = async function openHomeLien() {
  const H = HomeLien, wrap = document.createElement("div");
  wrap.className = "home-lien";
  const draw = () => renderHomeLien(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderHomeLien(fresh);
    ["hln-info", "hln-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.hln && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") H.set(caseData, { [x.dataset.hln]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.hln) done(H.set(caseData, { [x.dataset.hln]: x.type === "checkbox" ? x.checked : x.value }), x.tagName !== "INPUT" || x.type === "checkbox");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("hlnAddPay" in b.dataset) { const f = {}; wrap.querySelectorAll(".hln-add [data-pay]").forEach(i => { f[i.dataset.pay] = i.value; }); done(H.addPayment(caseData, f)); }
    else if (b.dataset.hlnRemove) done(H.removePayment(caseData, b.dataset.hlnRemove));
    else if (b.dataset.hlnDoc) { const r = draftHomeLienDoc(b.dataset.hlnDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.hlnOpen) { wrap.closest("dialog")?.close(); ({ contractor: () => openContractorDispute?.(), smallclaims: () => openSmallClaims?.() })[b.dataset.hlnOpen]?.(); }
  });
  await openDialog({ title: "Lien on my home", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
