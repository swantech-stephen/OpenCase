// Function Module: Jury demand (#660). Case → Jury demand: whether a demand is on record, the deadline from the last
// pleading, which counts usually go to a jury, and the demand or (when late) the motion for a jury trial.
window.jdEsc = function jdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.jdLaw = function jdLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) || "US"; };
window.jdAllowsJury = function jdAllowsJury() { const ctx = getDocumentContext(); return Jurisdictions.allowsJury(ctx.jurisdiction, ctx.info && ctx.info.courtType); };

/** Drafts the demand, or the motion for a jury trial when late; returns { title } */
window.draftJuryDemand = function draftJuryDemand(which = "demand", reason = "") {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const role = ctx.activeRole || "Plaintiff", other = ctx.opposingRole || "Defendant";
  const late = which === "motion";
  const title = late ? "MOTION FOR JURY TRIAL" : "DEMAND FOR JURY TRIAL";
  const body = late ? JuryDemand.motionHtml(caseData, { law: jdLaw(), role, other, reason }) : JuryDemand.demandHtml(caseData, { law: jdLaw(), role });
  const html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, title)}</div>`;
  const name = late ? "Motion for jury trial" : "Jury demand";
  createDraft(late ? "motion-jury-trial" : "jury-demand", name, html);
  saveCaseState();
  return { title: name };
};

window.renderJuryDemand = function renderJuryDemand(wrap) {
  const l = jdLaw(), r = JuryDemand.RULES[l] || JuryDemand.RULES.STATE, allows = jdAllowsJury();
  const s = JuryDemand.state(caseData);
  const rec = JuryDemand.onRecord(caseData);
  const due = JuryDemand.dueOn(caseData, l);
  const today = new Date().toISOString().slice(0, 10);
  const late = !rec.length && due && due < today;
  const fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const label = { jury: "Jury", judge: "Judge", both: "Jury, then judge", unclear: "Unclear" };
  wrap.innerHTML = `
    <p class="field-hint">In federal court a jury is waived unless someone demands one in time: ${r === JuryDemand.RULES.US ? "14 days after the last pleading is served" : "check your court's rule"}. Claims for money usually go to a jury; claims for an injunction or other equitable relief usually go to the judge.</p>
    <p class="jd-status ${rec.length ? "jd-ok" : "jd-none"}"><strong>${rec.length ? rec.map(x => jdEsc(x.label)).join("; ") : allows ? "No jury demand on record" : "This court doesn't hold jury trials"}</strong>${due && !rec.length ? ` · due ${jdEsc(fmt(due))}` : ""}</p>
    <div class="jd-fields">
      <label>Last pleading <input class="field-input" data-jd="lastPleading" value="${jdEsc(s.lastPleading || "")}" placeholder="Answer, reply to counterclaim…"></label>
      <label>Served on <input class="field-input" type="date" data-jd="lastPleadingOn" value="${jdEsc(s.lastPleadingOn || "")}"></label>
      ${r.ask ? `<label>Days your rule gives <input class="field-input" type="number" min="1" data-jd="days" value="${s.days || ""}"></label>` : ""}
      <label class="jd-check"><input type="checkbox" data-jd="byMail"${s.byMail ? " checked" : ""}> Served by mail (3 more days)</label>
      <label>Separate demand filed <input class="field-input" type="date" data-jd="filedOn" value="${jdEsc(s.filedOn || "")}"></label>
    </div>
    <h3 class="jd-heading">Counts</h3>
    <ul class="jd-counts">${JuryDemand.countTrial(caseData).map(c => `<li><span class="jd-badge jd-${c.trial}">${label[c.trial]}</span> <span><strong>${jdEsc(c.title)}</strong>: ${jdEsc(c.why)}</span></li>`).join("") || `<li class="muted">No counts yet.</li>`}</ul>
    ${JuryDemand.missing(caseData, { law: l, allowsJury: allows, today }).map(m => `<p class="field-hint jd-missing">${jdEsc(m)}</p>`).join("")}
    ${allows && !rec.length ? (late
      ? `<label class="jd-reason">Why the demand is late <textarea class="field-input" data-jd-reason rows="2"></textarea></label><button type="button" class="btn btn-primary" data-jd-draft="motion">Draft motion for jury trial</button>`
      : `<button type="button" class="btn btn-primary" data-jd-draft="demand">Draft jury demand</button>`) : ""}
    <p class="field-hint">Drafts only; this is information, not legal advice.</p>`;
};

window.openJuryDemand = async function openJuryDemand() {
  const wrap = document.createElement("div");
  wrap.className = "jury-demand";
  const draw = () => renderJuryDemand(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const k = ev.target.dataset.jd;
    if (!k) return;
    JuryDemand.set(caseData, { [k]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-jd-draft]");
    if (!btn) return;
    const out = draftJuryDemand(btn.dataset.jdDraft, wrap.querySelector("[data-jd-reason]")?.value || "");
    notify(`Drafted ${out.title}.`, "success");
  });
  await openDialog({ title: "Jury demand", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
