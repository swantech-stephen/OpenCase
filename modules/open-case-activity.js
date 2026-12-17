// Function Module: Keep the case moving (#672). Case → Keep the case moving: the last order and activity, the
// dormant-case and inactivity warnings, next steps, a status report, and the renewal window after a dismissal.
window.caEsc = function caEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.caLaw = function caLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };

/** Drafts the status report (with a conference request) or the renewal paragraph; returns { title } or { error } */
window.draftCaseActivity = function draftCaseActivity(which = "status", plans = "") {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const role = ctx.activeRole || "Plaintiff";
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  if (which === "renewal") {
    const s = CaseActivity.state(caseData);
    if (!s.dismissedOn) return { error: "Enter the date the case was dismissed first." };
    if (s.withPrejudice) return { error: "A case dismissed with prejudice can't be renewed." };
    const t = "RENEWED COMPLAINT";
    const original = [caseData.caseInfo && caseData.caseInfo.caseNumber ? `Civil Action No. ${caseData.caseInfo.caseNumber}` : ""].filter(Boolean).join("");
    createDraft("complaint-renewed", "Renewed complaint", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${CaseActivity.renewalHtml(caseData, { originalCase: original, court: ctx.court || "" })}<p style="text-indent: 0.5in; margin: 0;">[Restate the allegations and counts of the original complaint.]</p>${chrome.signatureBlock(ctx)}`));
    saveCaseState();
    return { title: "Renewed complaint" };
  }
  const t = "STATUS REPORT AND REQUEST FOR SCHEDULING CONFERENCE";
  createDraft("status-report", "Status report", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${CaseActivity.statusReportHtml(caseData, { law: caLaw(), role, plans })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Status report" };
};

window.renderCaseActivity = function renderCaseActivity(wrap) {
  const s = CaseActivity.state(caseData), st = CaseActivity.status(caseData, { law: caLaw() });
  const fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "—");
  wrap.innerHTML = `
    <dl class="ca-facts">
      <dt>Filed</dt><dd>${caEsc(fmt(st.filedOn))}</dd>
      <dt>Last written order</dt><dd>${caEsc(fmt(st.lastOrder.date))}${st.lastOrder.text ? ` <span class="muted">${caEsc(st.lastOrder.text)}</span>` : ""}</dd>
      <dt>Last activity</dt><dd>${caEsc(fmt(st.lastActivity.date))}${st.lastActivity.date ? ` <span class="muted">${st.quietFor} days ago</span>` : ""}</dd>
      ${st.dormantOn ? `<dt>Automatic dismissal</dt><dd>${caEsc(fmt(st.dormantOn))} <span class="muted">unless a written order is entered (${caEsc(st.rules.dormant)})</span></dd>` : ""}
    </dl>
    ${st.warnings.length ? `<ul class="ca-warnings">${st.warnings.map(w => `<li>${caEsc(w)}</li>`).join("")}</ul>` : `<p class="ca-ok">No inactivity warnings.</p>`}
    ${s.dismissedOn ? "" : `<section class="ca-next"><h4>Ways to keep it moving</h4><ul>${CaseActivity.nextSteps(caseData).map(n => `<li>${caEsc(n.text)}</li>`).join("")}</ul>
      <label>What you plan to do next (for the status report) <textarea class="field-input" data-ca-plans rows="2"></textarea></label>
      <div class="ca-actions"><button type="button" class="btn btn-primary" data-ca-draft="status">Draft status report</button></div></section>`}
    <details class="ca-dismissed"${s.dismissedOn ? " open" : ""}><summary>The case was dismissed</summary>
      <div class="ca-fields">
        <label>Dismissed on <input class="field-input" type="date" data-ca="dismissedOn" value="${caEsc(s.dismissedOn || "")}"></label>
        <label>Limitations period ends <input class="field-input" type="date" data-ca="limitationsEnd" value="${caEsc(s.limitationsEnd || "")}"></label>
        <label class="ca-check"><input type="checkbox" data-ca="withPrejudice"${s.withPrejudice ? " checked" : ""}> With prejudice</label>
      </div>
      ${st.renewalBy ? `<p>Renew by <strong>${caEsc(fmt(st.renewalBy))}</strong> (${caEsc(st.rules.renewal)}).</p><div class="ca-actions"><button type="button" class="btn" data-ca-draft="renewal">Draft renewed complaint</button></div>` : ""}
    </details>
    <p class="field-hint">Built from the docket, e-filings, service and rulings recorded in the case. Check your court's rules; this is information, not legal advice.</p>`;
};

window.openCaseActivity = async function openCaseActivity() {
  const wrap = document.createElement("div");
  wrap.className = "case-activity";
  const draw = () => renderCaseActivity(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const k = ev.target.dataset.ca;
    if (!k) return;
    CaseActivity.set(caseData, { [k]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-ca-draft]");
    if (!btn) return;
    const out = draftCaseActivity(btn.dataset.caDraft, wrap.querySelector("[data-ca-plans]")?.value || "");
    if (out.error) notify(out.error, "error"); else notify(`Drafted the ${out.title.toLowerCase()}.`, "success");
  });
  await openDialog({ title: "Keep the case moving", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
