// Function Module: Enforce a settlement (#690). Case → Enforce a settlement: how the deal was made, what's owed, whether
// the case was dismissed; warnings, a demand letter and the motion to enforce.
window.esEsc = function esEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the demand letter (letter: true) or the motion to enforce; returns { title } or { error } */
window.draftEnforceSettlement = function draftEnforceSettlement({ letter = false } = {}) {
  const v = EnforceSettlement.state(caseData);
  if (!v.terms) return { error: "Write out the agreed terms first." };
  const ctx = getDocumentContext();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: ${letter ? 1.5 : 2}; padding: 20px;">${body}</div>`;
  if (letter) {
    const html = EnforceSettlement.demandHtml(caseData, { from: ctx.activeParty || ctx.activeRole, to: (ctx.opposingParty || ctx.opposingRole || "") });
    createDraft("demand-letter", "Settlement enforcement demand", wrap(html));
    if (!v.demandSentOn) notify("When you send it, enter the date in Enforce a settlement.", "info");
    saveCaseState();
    return { title: "Settlement enforcement demand" };
  }
  const chrome = courtDocumentChrome(), t = "MOTION TO ENFORCE SETTLEMENT AGREEMENT";
  const body = EnforceSettlement.motionHtml(caseData, { movant: ctx.activeRole || "Plaintiff" });
  createDraft("motion", "Motion to enforce settlement", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Motion to enforce settlement" };
};

window.renderEnforceSettlement = function renderEnforceSettlement(wrap) {
  const E = EnforceSettlement, v = E.state(caseData);
  const radios = (name, map, cur) => `<fieldset class="es-radios"><legend>${esEsc(name[1])}</legend>${Object.entries(map).map(([k, d]) => `<label><input type="radio" name="es-${name[0]}" value="${k}"${cur === k ? " checked" : ""}> ${esEsc(d)}</label>`).join("")}</fieldset>`;
  const date = (k, label) => `<label>${esEsc(label)} <input type="date" class="field-input" data-es="${k}" value="${esEsc(v[k] || "")}"></label>`;
  const amt = (k, label) => `<label>${esEsc(label)} <input class="field-input" inputmode="decimal" data-es="${k}" value="${v[k] ? esEsc(E.money(v[k])) : ""}"></label>`;
  const hasAgreement = !!(caseData.settlement && caseData.settlement.agreement);
  wrap.innerHTML = `
    <p class="field-hint">If the other side agreed to settle and then doesn't pay or won't follow through, you can ask the court to enforce the deal.</p>
    ${hasAgreement ? `<p><button type="button" class="btn btn-sm" data-es-fill>Fill in from the settlement agreement</button></p>` : ""}
    ${radios(["how", "How was it agreed?"], E.HOW, v.how)}
    <div class="es-fields">
      ${date("agreedOn", "Agreed on")}${date("dueOn", "Payment or action due")}
      ${amt("amount", "Amount agreed")}${amt("paid", "Amount paid so far")}
      ${date("demandSentOn", "Demand letter sent")}${v.dismissed !== "no" ? date("dismissedOn", "Dismissed on") : "<span></span>"}
    </div>
    <label class="es-block">The terms <textarea class="field-input" rows="3" data-es="terms">${esEsc(v.terms || "")}</textarea></label>
    <label class="es-block">What they failed to do <textarea class="field-input" rows="2" data-es="breach">${esEsc(v.breach || "")}</textarea></label>
    ${radios(["dismissed", "Was the case dismissed?"], E.DISMISSED, v.dismissed)}
    ${radios(["ask", "What do you want the court to do?"], E.ASK, v.ask)}
    ${E.unpaid(v) ? `<p class="es-owed">Still owed: <strong>${esEsc(E.money(E.unpaid(v)))}</strong></p>` : ""}
    ${E.warnings(caseData).map(w => `<p class="field-hint es-warn">${esEsc(w)}</p>`).join("")}
    <div class="es-actions"><button type="button" class="btn" data-es-letter>Draft demand letter</button><button type="button" class="btn btn-primary" data-es-motion>Draft the motion</button></div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openEnforceSettlement = async function openEnforceSettlement() {
  const wrap = document.createElement("div");
  wrap.className = "enforce-settlement";
  const draw = () => renderEnforceSettlement(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, m = /^es-(how|dismissed|ask)$/.exec(t.name || "");
    if (m) EnforceSettlement.set(caseData, { [m[1]]: t.value });
    else if (t.dataset.es) EnforceSettlement.set(caseData, { [t.dataset.es]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-es-fill")) { EnforceSettlement.fromAgreement(caseData); saveCaseState(); draw(); return; }
    if (!btn.hasAttribute("data-es-letter") && !btn.hasAttribute("data-es-motion")) return;
    const out = draftEnforceSettlement({ letter: btn.hasAttribute("data-es-letter") });
    notify(out.error || `Drafted the ${out.title.toLowerCase()}.`, out.error ? "error" : "success");
  });
  await openDialog({ title: "Enforce a settlement", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
