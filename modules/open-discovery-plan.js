// Function Module: openDiscoveryPlan, draftDiscoveryPlan (issue #482)
// Discovery → Discovery plan (Rule 26(f)): the conference, the proposed dates counted from it, the subjects of
// discovery from the proof chart, ESI and privilege terms; drafts the report, logs the conference in
// correspondence, and puts the dates on the calendar once the court enters its order. DiscoveryPlan holds the logic.

/** Drafts the Rule 26(f) report into the drafts list and returns the draft */
window.draftDiscoveryPlan = function draftDiscoveryPlan() {
  const ctx = getDocumentContext();
  const title = "RULE 26(f) REPORT AND PROPOSED DISCOVERY PLAN";
  const html = `
    ${docCourtHeader(ctx)}
    ${docCaption(ctx)}
    ${docTitleBlock(title)}
    ${DiscoveryPlan.bodyHtml(caseData, { we: ctx.activeRole, they: ctx.opposingRole, fmt: d => ClerkDates.formatDate(d) })}
    ${docSignatureBlock(ctx)}
    ${docCertificateOfService(ctx, title)}`;
  createDraft("discovery-plan", "Rule 26(f) Report and Proposed Discovery Plan", html);
  saveCaseState();
  return caseData.drafts[0];
};

window.openDiscoveryPlan = function openDiscoveryPlan() {
  const wrap = document.createElement("div");
  wrap.className = "dp";
  const fmt = d => (d ? ClerkDates.formatDate(d) : "");
  const draw = () => {
    const p = DiscoveryPlan.plan(caseData);
    const ds = DiscoveryPlan.dates(caseData);
    const needs = DiscoveryPlan.needs(caseData);
    const missing = DiscoveryPlan.missing(caseData);
    wrap.innerHTML = `
      <p class="muted">The parties confer, then file a plan for discovery. This drafts it from your case; read it and fill in what's marked before filing. General information about what the rule asks for, not advice.</p>
      ${DiscoveryPlan.federal(caseData) ? "" : `<p class="dp-note">Rule 26(f) is a federal rule. Your court may not require this report, or may have its own form: check its rules or the judge's standing order.</p>`}
      <div class="dp-grid">
        <label>Conference date <input type="date" data-f="conference" value="${esc(p.conference || "")}"></label>
        <label>Conferred with <input type="text" data-f="with" value="${esc(p.with || "")}" placeholder="Their attorney's name"></label>
        <label>How <select data-f="method">${Correspondence.METHODS.map(m => `<option${(p.method || "Phone call") === m ? " selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
        <label>Months of discovery <input type="number" min="1" max="36" data-f="months" value="${esc(p.months || DiscoveryPlan.DEFAULT_MONTHS)}"></label>
      </div>
      <h4>Proposed dates</h4>
      <table class="dp-dates"><tbody>${ds.map(d => `<tr><td>${esc(d.label)}${d.rule ? ` <span class="muted">${esc(d.rule)}</span>` : ""}</td>
        <td><input type="date" data-date="${d.id}" value="${esc(d.date)}" aria-label="${esc(d.label)}">${d.changed ? ` <button type="button" class="btn-link" data-reset="${d.id}">Use the count${d.counted ? ` (${esc(fmt(d.counted))})` : ""}</button>` : ""}</td></tr>`).join("")}</tbody></table>
      <h4>Subjects of discovery (from the proof chart)</h4>
      ${needs.length ? `<ul class="dp-needs">${needs.map(n => `<li>${esc(n.element)} <span class="muted">${esc(n.count)}${n.status === "disputed" ? " · disputed" : ""}</span></li>`).join("")}</ul>` : `<p class="muted">Every element has support, or the proof chart is empty. Add elements on the case board to list what discovery is for.</p>`}
      <details><summary>Electronically stored information, privilege and limits</summary>
        <label>ESI <textarea rows="3" data-f="esi" placeholder="${esc(DiscoveryPlan.ESI)}">${esc(p.esi || "")}</textarea></label>
        <label>Privilege <textarea rows="3" data-f="privilege" placeholder="${esc(DiscoveryPlan.PRIVILEGE)}">${esc(p.privilege || "")}</textarea></label>
        <label>Changes to discovery limits <textarea rows="2" data-f="limits" placeholder="None proposed">${esc(p.limits || "")}</textarea></label>
      </details>
      ${missing.length ? `<p class="dp-missing">Still to fill in: ${esc(missing.join("; "))}.</p>` : ""}
      <div class="dp-actions">
        <button type="button" class="btn btn-primary" data-draft>Draft the report</button>
        <button type="button" class="btn" data-log${p.conference ? "" : " disabled"}>${p.logged ? "Update the conference in correspondence" : "Log the conference in correspondence"}</button>
        <button type="button" class="btn" data-cal${p.conference ? "" : " disabled"}>The court entered these dates: add to calendar</button>
      </div>`;
    const save = () => { saveCaseState(); draw(); };
    wrap.querySelectorAll("[data-f]").forEach(el => el.addEventListener("change", () => { DiscoveryPlan.set(caseData, { [el.dataset.f]: el.value }); save(); }));
    wrap.querySelectorAll("[data-date]").forEach(el => el.addEventListener("change", () => { DiscoveryPlan.set(caseData, { dates: { [el.dataset.date]: el.value } }); save(); }));
    wrap.querySelectorAll("[data-reset]").forEach(el => el.addEventListener("click", () => { DiscoveryPlan.set(caseData, { dates: { [el.dataset.reset]: "" } }); save(); }));
    wrap.querySelector("[data-draft]").addEventListener("click", () => { draftDiscoveryPlan(); notify("The report is in your drafts."); });
    wrap.querySelector("[data-log]").addEventListener("click", () => { DiscoveryPlan.logConference(caseData); save(); notify("The conference is in your correspondence log."); });
    wrap.querySelector("[data-cal]").addEventListener("click", () => {
      const n = DiscoveryPlan.toCalendar(caseData);
      save(); if (window.renderAll) renderAll();
      notify(n ? `Added ${n} date${n === 1 ? "" : "s"} to the calendar.` : "Those dates are already on the calendar.");
    });
  };
  draw();
  return openDialog({ title: "Discovery plan (Rule 26(f))", content: wrap, actions: [{ label: "Close", value: null }] });
};
