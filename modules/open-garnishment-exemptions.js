// Function Module: Protect your money from garnishment (#714). Collect a judgment's other side: a bank account or
// paycheck is garnished; record it, list where the money came from, see what may be exempt and the claim deadline,
// and draft the claim of exemption with a request for a hearing.
window.geEsc = function geEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.geOpts = function geOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), debtor: ctx.activeRole || "Defendant" };
};
window.geMoney = function geMoney(c) { return c ? (c / 100).toFixed(2) : ""; };

window.draftGarnishmentClaim = function draftGarnishmentClaim() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), t = "CLAIM OF EXEMPTION AND REQUEST FOR HEARING";
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  createDraft("motion", "Claim of exemption from garnishment", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${GarnishmentExemptions.claimHtml(caseData, geOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Claim of exemption from garnishment" };
};

window.draftGarnishmentBankLetter = function draftGarnishmentBankLetter() {
  const name = getDocumentContext?.().activeParty?.name || "";
  createDraft("letter", "Letter to the bank about garnished funds", `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${GarnishmentExemptions.bankLetterHtml(caseData, { name })}</div>`);
  saveCaseState();
  return { title: "Letter to the bank about garnished funds" };
};

window.renderGarnishmentExemptions = function renderGarnishmentExemptions(wrap) {
  const G = GarnishmentExemptions, v = G.state(caseData), o = geOpts();
  const date = (k, label) => `<label>${geEsc(label)} <input type="date" class="field-input" data-ge="${k}" value="${geEsc(v[k] || "")}"></label>`;
  const amt = (k, label) => `<label>${geEsc(label)} <input inputmode="decimal" class="field-input" data-ge="${k}" value="${geMoney(v[k])}" placeholder="0.00"></label>`;
  const w = v.kind === "wages" && v.weeklyPay ? G.wageLimit(v.weeklyPay) : null;
  wrap.innerHTML = `
    <p class="field-hint">If a creditor garnished your bank account or paycheck, some of that money may be protected by law. You usually have to claim it, quickly.</p>
    ${v.claimDue && !v.claimFiledOn ? `<p class="ge-due">Claim exemptions by ${geEsc(v.claimDue)}</p>` : ""}
    <div class="ge-fields">
      <label>What was garnished <select class="field-input" data-ge="kind">${Object.entries(G.KINDS).map(([k, d]) => `<option value="${k}"${v.kind === k ? " selected" : ""}>${geEsc(d)}</option>`).join("")}</select></label>
      <label>Bank or employer <input class="field-input" data-ge="garnishee" value="${geEsc(v.garnishee)}" placeholder="Who is holding the money"></label>
      ${date("servedOn", "Notice received on")}${date("claimDue", "Claim deadline on the notice")}
      ${amt("held", "Amount held ($)")}${v.kind === "wages" ? amt("weeklyPay", "Weekly take-home pay ($)") : ""}
    </div>
    ${w ? `<p class="ge-limit">At most <strong>$${(w.maxTaken / 100).toFixed(2)}</strong> a week can be taken for an ordinary debt; <strong>$${(w.protected / 100).toFixed(2)}</strong> is protected.</p>` : ""}
    <h4>Where the money came from</h4>
    <ul class="ge-sources">${v.sources.map((s, i) => `<li><span><strong>${geEsc(G.SOURCES[s.kind].label)}</strong>${s.amount ? ` $${(s.amount / 100).toFixed(2)}` : ""}${s.note ? ` · ${geEsc(s.note)}` : ""}${G.SOURCES[s.kind].law ? `<br><small>${geEsc(G.SOURCES[s.kind].law)}</small>` : ""}</span>
      <button type="button" class="btn btn-small" data-ge-remove="${i}" aria-label="Remove ${geEsc(G.SOURCES[s.kind].label)}">Remove</button></li>`).join("") || `<li class="field-hint">None listed yet.</li>`}</ul>
    <div class="ge-add">
      <select class="field-input" data-ge-new="kind" aria-label="Source of the money">${Object.entries(G.SOURCES).map(([k, d]) => `<option value="${k}">${geEsc(d.label)}</option>`).join("")}</select>
      <input inputmode="decimal" class="field-input" data-ge-new="amount" placeholder="Amount" aria-label="Amount from this source">
      <input class="field-input" data-ge-new="note" placeholder="Note (e.g. deposited on the 3rd)" aria-label="Note">
      <button type="button" class="btn" data-ge-add>Add</button>
    </div>
    <div class="ge-fields">${date("claimFiledOn", "Claim filed on")}${date("hearingOn", "Hearing on")}</div>
    ${G.warnings(caseData, o).map(t => `<p class="field-hint ge-warn">${geEsc(t)}</p>`).join("")}
    <div class="ge-actions"><button type="button" class="btn btn-primary" data-ge-draft>Draft the claim of exemption</button>${v.kind === "bank" ? ` <button type="button" class="btn" data-ge-letter>Write to the bank</button>` : ""}</div>`;
};

window.openGarnishmentExemptions = async function openGarnishmentExemptions() {
  const wrap = document.createElement("div");
  wrap.className = "garnishment-exemptions";
  const draw = () => renderGarnishmentExemptions(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (!t.dataset.ge) return;
    GarnishmentExemptions.set(caseData, { [t.dataset.ge]: t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-ge-add")) {
      const val = k => wrap.querySelector(`[data-ge-new="${k}"]`).value;
      const out = GarnishmentExemptions.addSource(caseData, { kind: val("kind"), amount: val("amount"), note: val("note") });
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.geRemove != null) {
      GarnishmentExemptions.removeSource(caseData, btn.dataset.geRemove);
    } else if (btn.hasAttribute("data-ge-letter")) {
      draftGarnishmentBankLetter();
      notify("Drafted the letter to the bank.", "success");
      return;
    } else if (btn.hasAttribute("data-ge-draft")) {
      draftGarnishmentClaim();
      notify("Drafted the claim of exemption.", "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Protect my money from garnishment", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
