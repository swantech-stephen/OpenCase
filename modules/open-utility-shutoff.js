// Function Module: Utility shutoff (#831). The account, the notice and shutoff dates, the household, what's been
// asked for, and drafts of a payment plan request, a medical certificate cover letter, a commission complaint and a
// checklist. Logic in utility-shutoff.js.
window.ushEsc = function ushEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the payment plan request ("plan"), medical certificate cover ("cert"), complaint ("complaint") or checklist ("checklist") */
window.draftUtilityDoc = function draftUtilityDoc(which = "plan") {
  const U = UtilityShutoff;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "plan" ? ["letter", "Request for a utility payment plan", U.planHtml(caseData, { name })]
    : which === "cert" ? ["letter", "Medical certificate cover letter", U.certCoverHtml(caseData, { name })]
    : which === "complaint" ? ["letter", "Complaint to the utility commission", U.complaintHtml(caseData, { name })]
    : which === "checklist" ? ["brief", "Utility shutoff checklist", U.checklistHtml(caseData)] : [];
  if (!title) return { error: "Document is plan, cert, complaint or checklist." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderUtilityShutoff = function renderUtilityShutoff(wrap) {
  const U = UtilityShutoff, e = ushEsc, t = U.read(caseData), d = U.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-ush="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, label, opts, blank = "—") => `<label>${label} <select class="field-input" data-ush="${k}">${blank != null ? `<option value="">${blank}</option>` : ""}${Object.entries(opts).filter(([v]) => v).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const yn = { yes: "Yes", no: "No" };
  wrap.innerHTML = `
    <p class="field-hint">Call the utility before the shutoff date. A payment plan, a medical certificate, energy assistance or a complaint to the state commission can keep the lights on.</p>
    <div class="ush-grid">
      ${inp("utility", "Utility")}${sel("service", "Service", U.SERVICES)}${sel("state", "State", Object.fromEntries(Object.entries(U.STATES).map(([k, s]) => [k, s.name])))}
      ${sel("owner", "Who runs it", U.OWNERS)}${inp("account", "Account number")}
      <label>Past due <input class="field-input" data-ush="pastDue" value="${t.pastDue ? (t.pastDue / 100).toFixed(2) : ""}" inputmode="decimal"></label>
      ${inp("noticeOn", "Notice date", "date")}${inp("shutoffOn", "Shutoff date on notice", "date")}${inp("shutOffOn", "Actually shut off", "date")}
      ${sel("medical", "Medical condition in home?", yn)}${sel("elderly", "Adult 65+ in home?", yn)}${sel("children", "Young children?", yn)}
      ${inp("medicalCertOn", "Medical certificate sent", "date")}${inp("planAskedOn", "Plan asked for", "date")}${sel("planResult", "Plan", U.RESULTS, null)}
      ${inp("assistanceOn", "Applied for assistance", "date")}${inp("complaintOn", "Complaint filed", "date")}</div>
    ${d.daysLeft != null || d.certUntil || t.pastDue ? `<p class="ush-total">${[d.daysLeft != null && (d.daysLeft < 0 ? `shutoff date <strong>passed</strong>` : `<strong>${d.daysLeft} day${d.daysLeft === 1 ? "" : "s"}</strong> until shutoff`), d.certUntil && `certificate delay about <strong>${e(d.certUntil)}</strong>`, t.pastDue && `past due ${e(U.money(t.pastDue))}`].filter(Boolean).join(" · ")}</p>` : ""}
    <div class="ush-actions">
      <button type="button" class="btn btn-primary" data-ush-doc="plan">Draft: ask for a payment plan</button>
      <button type="button" class="btn" data-ush-doc="cert">Draft: medical certificate cover</button>
      <button type="button" class="btn" data-ush-doc="complaint">Draft: complaint to the commission</button>
      <button type="button" class="btn" data-ush-doc="checklist">Draft: what to gather</button>
    </div>
    <div class="ush-warn">${U.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Protections vary by state and by utility. Information, not legal advice.</p>`;
};

window.openUtilityShutoff = async function openUtilityShutoff() {
  const U = UtilityShutoff, wrap = document.createElement("div");
  wrap.className = "utility-shutoff";
  const draw = () => renderUtilityShutoff(wrap);
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (!x.dataset.ush) return; const r = U.set(caseData, { [x.dataset.ush]: x.value }); if (r.error) return notify(r.error, "error"); saveCaseState(); draw(); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-ush-doc]");
    if (!b) return;
    const r = draftUtilityDoc(b.dataset.ushDoc);
    r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Utility shutoff", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
