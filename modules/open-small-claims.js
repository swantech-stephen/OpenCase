// Small claims (#519): turn the mode on, check the limit, draft the statement of claim, choose how to serve, and
// print the hearing kit. The logic is in small-claims.js.
const scEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Small claims mode hides menu items for tools small claims rarely uses (they stay in search) */
window.applySmallClaimsMode = function applySmallClaimsMode() {
  const on = Boolean(window.caseData && SmallClaims.state(caseData).on);
  document.body.classList.toggle("small-claims-mode", on);
  return on;
};

window.setSmallClaims = function setSmallClaims(fields) {
  const out = SmallClaims.set(caseData, fields || {});
  saveCaseState();
  applySmallClaimsMode();
  renderAll();
  return out;
};

window.smallClaimsStatus = function smallClaimsStatus() {
  const st = SmallClaims.state(caseData);
  const claim = SmallClaims.statementOfClaim(caseData);
  return { ...st, limit: SmallClaims.limitFor(st), check: SmallClaims.checkAmount(caseData, claim.amount), rules: SmallClaims.rules(caseData) };
};

/** Drafts the statement of claim from the chronology and damages */
window.draftSmallClaimStatement = function draftSmallClaimStatement() {
  const claim = SmallClaims.statementOfClaim(caseData);
  if (!claim.facts && !claim.amount) return { error: "Add facts to the chronology and amounts under Damages first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "STATEMENT OF CLAIM";
  const body = claim.text.split("\n\n").map(p => `<p>${scEsc(p).replace(/\n/g, "<br>")}</p>`).join("");
  createDraft("small-claim", "Statement of Claim",
    `<div data-template="small-claim" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
      ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0], amount: claim.amount, check: SmallClaims.checkAmount(caseData, claim.amount) };
};

window.smallClaimsHearingKit = function smallClaimsHearingKit() {
  return SmallClaims.hearingKit(caseData, { exhibits: CaseDocs.exhibits(caseData), people: People.kept(caseData) });
};

window.openSmallClaims = function openSmallClaims() {
  const S = SmallClaims;
  const wrap = document.createElement("div");
  wrap.className = "sc";
  let tab = "claim";
  const draw = () => {
    const st = S.state(caseData);
    const claim = S.statementOfClaim(caseData);
    const lim = S.limitFor(st);
    const chk = S.checkAmount(caseData, claim.amount);
    const r = S.rules(caseData);
    const kit = smallClaimsHearingKit();
    const tabs = [["claim", "Your claim"], ["serve", "Serving them"], ["hearing", "Hearing kit"]];
    wrap.innerHTML = `
      <label class="sc-on"><input type="checkbox" name="on"${st.on ? " checked" : ""}> This is a small claims case <span class="field-hint">(menus show the tools small claims uses; the rest stay in search)</span></label>
      <div class="sc-tabs" role="tablist">${tabs.map(([id, l]) => `<button type="button" role="tab" class="btn btn-sm sc-tab${tab === id ? " active" : ""}" aria-selected="${tab === id}" data-tab="${id}">${l}</button>`).join("")}</div>
      ${tab === "claim" ? `
        <div class="sc-grid">
          <label>State <select class="field-input" name="state"><option value="">Choose</option>${Object.keys(S.LIMITS).map(k => `<option${st.state === k ? " selected" : ""}>${k}</option>`).join("")}${st.state && !S.LIMITS[st.state] ? `<option selected>${scEsc(st.state)}</option>` : ""}</select></label>
          <label>Limit you checked ($) <input class="field-input" name="limit" type="number" min="0" value="${st.limit || ""}" placeholder="${lim && !lim.entered ? lim.limit : ""}"></label>
          <label class="sc-check"><input type="checkbox" name="business"${st.business ? " checked" : ""}> Filing for a business</label>
        </div>
        <p class="sc-amount ${chk.ok === false ? "sc-over" : chk.ok ? "sc-ok" : ""}" role="status">${scEsc(chk.message)}${lim?.source ? ` <a href="${scEsc(lim.source)}" target="_blank" rel="noopener">Check the limit</a>` : ""}</p>
        <div class="sc-cols">
          <div><h3 class="sc-h">Usually allowed</h3><ul>${r.allows.map(x => `<li>${scEsc(x)}</li>`).join("")}</ul></div>
          <div><h3 class="sc-h">Usually not</h3><ul>${r.usuallyNot.map(x => `<li>${scEsc(x)}</li>`).join("")}</ul></div>
        </div>
        ${r.notes.length ? `<h3 class="sc-h">${scEsc(r.court)}${r.cite ? ` (${scEsc(r.cite)})` : ""}</h3><ul>${r.notes.map(x => `<li>${scEsc(x)}</li>`).join("")}</ul>` : ""}
        <h3 class="sc-h">Statement of claim</h3>
        <pre class="sc-statement">${scEsc(claim.text)}</pre>
        <div class="sc-actions"><button type="button" class="btn btn-primary sc-draft">Draft the statement of claim</button>
          <button type="button" class="btn sc-damages">Damages</button></div>`
      : tab === "serve" ? `
        <p class="field-hint">After you file, the other side must get a copy in a way the court accepts. Ask the clerk which ways your court uses.</p>
        <ul class="sc-serve">${S.SERVICE_METHODS.map(m => `<li><strong>${scEsc(m.label)}</strong><br><span class="field-hint">${scEsc(m.detail)}</span></li>`).join("")}</ul>
        <p>When it's done, log it so the hearing kit and deadlines know.</p>
        <div class="sc-actions"><button type="button" class="btn btn-primary sc-service">Log service</button></div>`
      : `
        <h3 class="sc-h">Your two-minute story</h3><ol class="sc-story">${kit.story.map(x => `<li>${scEsc(x)}</li>`).join("")}</ol>
        <h3 class="sc-h">Exhibits, in order (3 copies each)</h3>
        ${kit.exhibits.length ? `<ol class="sc-ex">${kit.exhibits.map(e => `<li>${scEsc(e.id)} ${scEsc(e.name)}</li>`).join("")}</ol>` : `<p class="muted">No exhibits yet.</p>`}
        <h3 class="sc-h">Witnesses to bring</h3>
        ${kit.witnesses.length ? `<ul>${kit.witnesses.map(w => `<li>${scEsc(w.name)}${w.knows ? ` <span class="field-hint">(${scEsc(w.knows)})</span>` : ""}</li>`).join("")}</ul>` : `<p class="muted">None listed. Add people with the Witness role under People.</p>`}
        <h3 class="sc-h">If they don't show up</h3><p>${scEsc(kit.noShow)}</p>
        <ul class="field-hint">${kit.reminders.map(x => `<li>${scEsc(x)}</li>`).join("")}</ul>
        <div class="sc-actions"><button type="button" class="btn sc-print">Print the kit</button>
          <button type="button" class="btn sc-collect">After judgment: collecting</button></div>`}
      <p class="field-hint">This is information about how small claims courts usually work, not legal advice. ${scEsc(S.CHECK)}</p>`;
  };
  const save = () => {
    const v = n => wrap.querySelector(`[name=${n}]`);
    const fields = { on: v("on").checked };
    if (v("state")) Object.assign(fields, { state: v("state").value, limit: v("limit").value, business: v("business").checked });
    setSmallClaims(fields);
    draw();
  };
  wrap.addEventListener("change", ev => { if (ev.target.matches("[name]")) save(); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; draw(); return; }
    const close = () => wrap.closest("dialog")?.close();
    if (b.matches(".sc-draft")) {
      const out = draftSmallClaimStatement();
      if (out.error) return notify(out.error, "error");
      close();
      notify(out.check.ok === false ? "Drafted, but the amount is over the limit: check it before filing." : "Drafted the statement of claim.", out.check.ok === false ? "warning" : "success");
    } else if (b.matches(".sc-damages")) { close(); openDamages(); }
    else if (b.matches(".sc-service")) { close(); openServiceLog(); }
    else if (b.matches(".sc-collect")) { close(); openJudgmentCollection(); }
    else if (b.matches(".sc-print")) {
      const w = window.open("", "_blank");
      if (!w) return notify("Allow pop-ups to print.", "error");
      w.document.write(`<!DOCTYPE html><title>Hearing kit</title><body style="font-family: Georgia, serif; max-width: 7in; margin: auto">${wrap.innerHTML.replace(/<button[^>]*>.*?<\/button>/g, "").replace(/<label class="sc-on">.*?<\/label>/s, "")}</body>`);
      w.document.close(); w.print();
    }
  });
  draw();
  openDialog({ title: "Small claims", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
