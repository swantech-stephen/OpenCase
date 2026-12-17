// Function Module: Subscription cancellations (#903). The company and plan, each charge, every attempt to cancel,
// the state's automatic renewal law and the card dispute window, with drafts. Logic in subscription-cancel.js.
window.sbcEsc = function sbcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the written cancellation ("cancel"), the card dispute ("dispute"), or a complaint to the attorney general ("ag") or the FTC ("ftc") */
window.draftSubscriptionCancelDoc = function draftSubscriptionCancelDoc(which = "cancel") {
  const S = SubscriptionCancel;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "cancel" ? ["Cancellation and refund request", S.cancelHtml(caseData, { name })]
    : which === "dispute" ? ["Card dispute: charges after cancelling", S.disputeHtml(caseData, { name })]
    : which === "ag" ? ["Attorney general complaint: subscription", S.complaintHtml(caseData, { name, to: "ag" })]
    : which === "ftc" ? ["FTC complaint: subscription", S.complaintHtml(caseData, { name, to: "ftc" })] : [];
  if (!title) return { error: "Document is cancel, dispute, ag or ftc." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderSubscriptionCancel = function renderSubscriptionCancel(wrap) {
  const S = SubscriptionCancel, e = sbcEsc, t = S.read(caseData), a = S.account(caseData), L = S.law(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-sbc="${k}" value="${e(type === "num" ? (t[k] ? (t[k] / 100).toFixed(2) : "") : t[k])}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-sbc="${k}"><option value="">—</option>${Object.entries(map).map(([o, l]) => `<option value="${o}"${t[k] === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const states = Object.fromEntries(Object.entries(S.STATES).map(([k, v]) => [k, v.name]));
  wrap.innerHTML = `
    <h4 class="sbc-first">The subscription</h4>
    <div class="sbc-grid">${inp("company", "Company")}${inp("plan", "Plan or service")}${sel("state", "Your state", states)}${inp("signupOn", "Signed up", "date")}
      ${sel("signupMethod", "Signed up how", S.SIGNUP)}${inp("price", "Price ($)", "num")}${sel("period", "Billed", S.PERIOD)}${sel("payment", "Paid with", S.PAYMENT)}
      ${sel("renewalNotice", "Told clearly it would renew?", S.NOTICE)}</div>
    ${L ? `<p class="field-hint">${e(L.name)}: ${e(L.cite)}${L.online ? ". An online sign-up must be cancellable online." : "."}</p>` : ""}
    <h4>Times you tried to cancel</h4>
    ${t.attempts.length ? `<ul class="sbc-list">${t.attempts.map(x => `<li>${e(x.date)} · ${e(S.METHOD[x.method])}${x.confirmation ? ` · #${e(x.confirmation)}` : ""}${x.said ? ` · ${e(x.said)}` : ""} <button type="button" class="btn btn-sm" data-sbc-remove="attempts:${e(x.id)}" aria-label="Remove attempt on ${e(x.date)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="sbc-add" data-sbc-form="attempt">
      <input type="date" class="field-input" data-new="date" aria-label="Date you tried to cancel">
      <select class="field-input" data-new="method" aria-label="How you tried">${Object.entries(S.METHOD).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-new="confirmation" placeholder="Confirmation number" aria-label="Confirmation number">
      <input class="field-input" data-new="said" placeholder="What they said" aria-label="What they said">
      <button type="button" class="btn" data-sbc-add="attempt">Add attempt</button></div>
    <h4>Charges</h4>
    ${a.rows.length ? `<table class="sbc-table"><thead><tr><th>Date</th><th>Amount</th><th>After cancelling</th><th></th></tr></thead><tbody>${a.rows.map(r => `<tr${r.after ? ' class="sbc-after"' : ""}><td>${e(r.date)}</td><td class="sbc-num">${e(S.money(r.amount))}</td><td>${r.after ? (r.disputeOpen ? `Yes · dispute by ${e(r.disputeBy)}` : "Yes · window may be past") : "—"}</td><td><button type="button" class="btn btn-sm" data-sbc-remove="charges:${e(r.id)}" aria-label="Remove charge on ${e(r.date)}">Remove</button></td></tr>`).join("")}</tbody></table>
      <p class="sbc-total">Charged after you first tried to cancel: <strong>${e(S.money(a.afterTotal))}</strong></p>` : ""}
    <div class="sbc-add" data-sbc-form="charge">
      <input type="date" class="field-input" data-new="date" aria-label="Charge date">
      <input class="field-input" inputmode="decimal" data-new="amount" placeholder="Amount ($)" aria-label="Charge amount">
      <button type="button" class="btn" data-sbc-add="charge">Add charge</button></div>
    <div class="sbc-actions">
      <button type="button" class="btn btn-primary" data-sbc-doc="cancel">Draft: cancellation and refund</button>
      <button type="button" class="btn" data-sbc-doc="dispute">Draft: card dispute</button>
      <button type="button" class="btn" data-sbc-doc="ag">Draft: attorney general complaint</button>
      <button type="button" class="btn" data-sbc-doc="ftc">Draft: FTC complaint</button></div>
    <div class="sbc-links">
      <button type="button" class="btn-link" data-sbc-open="card">Card charge dispute</button>
      <button type="button" class="btn-link" data-sbc-open="smallclaims">Small claims</button></div>
    <div class="sbc-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openSubscriptionCancel = async function openSubscriptionCancel() {
  const S = SubscriptionCancel, wrap = document.createElement("div");
  wrap.className = "subscription-cancel";
  const draw = () => renderSubscriptionCancel(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.sbc) done(S.set(caseData, { [x.dataset.sbc]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.sbcAdd) {
      const f = {}; wrap.querySelectorAll(`[data-sbc-form="${b.dataset.sbcAdd}"] [data-new]`).forEach(i => { f[i.dataset.new] = i.value; });
      done(b.dataset.sbcAdd === "charge" ? S.addCharge(caseData, f) : S.addAttempt(caseData, f));
    } else if (b.dataset.sbcRemove) { const [list, rid] = b.dataset.sbcRemove.split(":"); done(S.remove(caseData, list, rid)); }
    else if (b.dataset.sbcDoc) { const r = draftSubscriptionCancelDoc(b.dataset.sbcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.sbcOpen) { wrap.closest("dialog")?.close(); b.dataset.sbcOpen === "card" ? openBillingDispute?.() : openSmallClaims?.(); }
  });
  await openDialog({ title: "Subscription won't cancel", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
