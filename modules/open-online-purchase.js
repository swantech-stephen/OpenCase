// Function Module: Online marketplace purchase (#911). Where it was bought, the order, what went wrong, the platform's
// claim window and the card dispute window side by side, contacts and drafts. Logic in online-purchase.js.
window.mkpEsc = function mkpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the message to the seller ("seller"), the claim statement ("claim") or the card dispute letter ("card") */
window.draftOnlinePurchaseDoc = function draftOnlinePurchaseDoc(which = "seller") {
  const O = OnlinePurchase;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "seller" ? ["Message to the seller", O.sellerHtml(caseData, { name })]
    : which === "claim" ? ["Buyer protection claim statement", O.claimHtml(caseData, { name })]
    : which === "card" ? ["Card dispute: online purchase", O.cardHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is seller, claim or card." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderOnlinePurchase = function renderOnlinePurchase(wrap) {
  const O = OnlinePurchase, e = mkpEsc, t = O.read(caseData), wins = O.windows(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-mkp="${k}" value="${e(type === "num" ? (t[k] ? (t[k] / 100).toFixed(2) : "") : t[k])}"></label>`;
  const sel = (k, label, opts, blank) => `<label>${label} <select class="field-input" data-mkp="${k}"><option value="">${blank}</option>${Object.entries(opts).map(([o, l]) => `<option value="${o}"${t[k] === o ? " selected" : ""}>${e(typeof l === "string" ? l : l.label)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="mkp-first">The order</h4>
    <div class="mkp-grid">${sel("platform", "Bought on", O.PLATFORMS, "Choose")}${sel("problem", "What went wrong", O.PROBLEM, "Choose")}
      ${inp("item", "Item")}${inp("seller", "Seller")}${inp("orderId", "Order number")}${inp("price", "Price ($)", "num")}
      ${sel("paidBy", "Paid with", O.PAID, "Choose")}${inp("orderedOn", "Ordered on", "date")}${inp("expectedOn", "Latest expected delivery", "date")}${inp("deliveredOn", "Delivered on", "date")}
      ${inp("claimOpenedOn", "Platform claim opened", "date")}${inp("claimNumber", "Claim or case number")}${t.paidBy === "card" || t.paidBy === "paypal" ? inp("disputeFiledOn", "Payment dispute filed", "date") : ""}</div>
    <div class="mkp-info">${wins.length ? `<ul class="mkp-windows">${wins.map(w => `<li class="${w.done ? "mkp-done" : w.daysLeft !== null && w.daysLeft <= 7 ? "mkp-soon" : ""}"><strong>${e(w.label)}</strong><span class="mkp-by">${w.done ? "Filed" : w.by ? `By ${e(w.by)}${w.daysLeft >= 0 ? ` · ${w.daysLeft} day${w.daysLeft === 1 ? "" : "s"} left` : " · ended"}` : "Add the dates"}</span><span class="mkp-rule">${e(w.rule)}</span></li>`).join("")}</ul>` : ""}</div>
    <h4>Messages and claim updates</h4>
    ${t.events.length ? `<ul class="mkp-list">${t.events.map(x => `<li>${e(x.date)} · ${e(O.EVENT[x.kind])}${x.who ? ` · ${e(x.who)}` : ""}${x.said ? ` · ${e(x.said)}` : ""} <button type="button" class="btn btn-sm" data-mkp-remove="${e(x.id)}" aria-label="Remove entry on ${e(x.date)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="mkp-add">
      <input type="date" class="field-input" data-new="date" aria-label="Date">
      <select class="field-input" data-new="kind" aria-label="What">${Object.entries(O.EVENT).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-new="who" placeholder="Who" aria-label="Who">
      <input class="field-input" data-new="said" placeholder="What was said" aria-label="What was said">
      <button type="button" class="btn" data-mkp-add>Add</button></div>
    <div class="mkp-actions">
      <button type="button" class="btn btn-primary" data-mkp-doc="seller">Draft: message to the seller</button>
      <button type="button" class="btn" data-mkp-doc="claim">Draft: claim statement</button>
      ${t.paidBy === "card" ? '<button type="button" class="btn" data-mkp-doc="card">Draft: card dispute</button>' : ""}</div>
    <div class="mkp-links">
      <button type="button" class="btn-link" data-mkp-open="card">Card charge dispute</button>
      <button type="button" class="btn-link" data-mkp-open="scam">Scam or fraud loss</button>
      <button type="button" class="btn-link" data-mkp-open="smallclaims">Small claims</button>
      <button type="button" class="btn-link" data-mkp-open="capture">Save the listing as evidence</button></div>
    <div class="mkp-warn">${O.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openOnlinePurchase = async function openOnlinePurchase() {
  const O = OnlinePurchase, wrap = document.createElement("div");
  wrap.className = "online-purchase";
  const draw = () => renderOnlinePurchase(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    // A typed field: refresh only the windows and warnings, so the field being typed into next isn't replaced
    const fresh = document.createElement("div"); renderOnlinePurchase(fresh);
    ["mkp-info", "mkp-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  // Keep what's typed as it's typed, so a redraw from another field (a list or a checkbox) never drops it
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.mkp && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") OnlinePurchase.set(caseData, { [x.dataset.mkp]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.mkp) done(O.set(caseData, { [x.dataset.mkp]: x.value }), x.tagName !== "INPUT");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("mkpAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".mkp-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(O.addEvent(caseData, f)); }
    else if (b.dataset.mkpRemove) done(O.removeEvent(caseData, b.dataset.mkpRemove));
    else if (b.dataset.mkpDoc) { const r = draftOnlinePurchaseDoc(b.dataset.mkpDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.mkpOpen) { wrap.closest("dialog")?.close(); ({ card: () => openBillingDispute?.(), scam: () => openScamLoss?.(), smallclaims: () => openSmallClaims?.(), capture: () => openWebCapture?.() })[b.dataset.mkpOpen]?.(); }
  });
  await openDialog({ title: "Online marketplace purchase", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
