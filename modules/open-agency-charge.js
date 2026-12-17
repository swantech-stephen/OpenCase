// Function Module: Job discrimination charge (#780). The acts, the 180/300-day window to file a charge with the EEOC
// (or 45 days to contact an EEO counselor for a federal employee), and the 90 days to sue after the right-to-sue
// notice. Drafts a dated timeline for the intake interview and a plain statement for the charge. Logic in agency-charge.js.
window.acEsc = function acEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.acDate = function acDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : ""; };

/** Drafts "timeline" or "statement"; returns { title } or { error } */
window.draftAgencyCharge = function draftAgencyCharge(kind = "statement") {
  const s = AgencyCharge.read(caseData);
  if (!s.acts.length) return { error: "Add at least one thing that happened, with its date." };
  const body = kind === "timeline" ? AgencyCharge.timelineHtml(caseData) : AgencyCharge.statementHtml(caseData);
  const title = kind === "timeline" ? "Discrimination timeline for the intake interview" : "Statement for the discrimination charge";
  const html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;"><h2 style="text-align: center; font-size: 13pt;">${acEsc(title.toUpperCase())}</h2>${body}<p style="font-size: 10pt; margin-top: 18px;">Prepared by the person filing for their own use; information, not legal advice.</p></div>`;
  createDraft("letter", title, html);
  saveCaseState();
  return { title };
};

window.renderAgencyCharge = function renderAgencyCharge(wrap) {
  const A = AgencyCharge, e = acEsc, s = A.read(caseData), acts = A.acts(caseData);
  wrap.innerHTML = `
    <p class="field-hint">Most job discrimination claims (race, color, religion, sex, national origin, age, disability, genetic information, or retaliation) need a charge with the EEOC or your state's agency before you can sue, and both steps have short deadlines.</p>
    <div class="ac-grid">
      <label>Employer <input class="field-input" data-ac="employer" value="${e(s.employer || "")}"></label>
      <label>Your job <input class="field-input" data-ac="jobTitle" value="${e(s.jobTitle || "")}"></label>
      <label class="ac-check"><input type="checkbox" data-ac-flag="current"${s.current === false ? "" : " checked"}> I still work there</label>
      <label class="ac-check"><input type="checkbox" data-ac-flag="stateAgency"${s.stateAgency ? " checked" : ""}> My state or city has an agency that enforces a law against this (300 days)</label>
      <label class="ac-check"><input type="checkbox" data-ac-flag="federalEmployee"${s.federalEmployee ? " checked" : ""}> I work for the federal government (45 days to an EEO counselor)</label>
    </div>
    <h3 class="ac-h">Because of</h3>
    <div class="ac-bases">${Object.entries(A.BASES).map(([k, b]) => `<label><input type="checkbox" data-ac-basis="${e(k)}"${s.bases.includes(k) ? " checked" : ""}> ${e(b.label)}</label>`).join("")}</div>
    <h3 class="ac-h">What happened</h3>
    <ul class="ac-acts">${acts.map(a => `<li class="${a.inTime ? "" : "is-late"}"><strong>${e(acDate(a.on))}</strong> ${e(a.what)}${a.who ? ` <span class="ac-who">(${e(a.who)})</span>` : ""} <span class="ac-last">${a.inTime ? `in time until ${e(acDate(a.lastDay))}` : `window ended ${e(acDate(a.lastDay))}`}</span> <button type="button" class="btn btn-small" data-ac-remove="${e(a.id)}" aria-label="Remove">×</button></li>`).join("") || "<li class=\"field-hint\">Nothing yet. Add each act on its own: a firing, a demotion, a denied promotion, a comment, a write-up.</li>"}</ul>
    <div class="ac-grid ac-add">
      <label>When <input type="date" class="field-input" data-ac-new="on"></label>
      <label class="ac-wide">What happened <input class="field-input" data-ac-new="what" placeholder="My supervisor moved me to nights after I complained"></label>
      <label>Who did it <input class="field-input" data-ac-new="who"></label>
      <button type="button" class="btn" data-ac-add>Add</button>
    </div>
    <h3 class="ac-h">The charge and the notice</h3>
    <div class="ac-grid">
      <label>${s.federalEmployee ? "Counselor contacted" : "Charge filed"} <input type="date" class="field-input" data-ac-date="filedOn" value="${e(s.filedOn || "")}"></label>
      <label>Charge number <input class="field-input" data-ac="chargeNumber" value="${e(s.chargeNumber || "")}"></label>
      <label>Right-to-sue notice received <input type="date" class="field-input" data-ac-date="rightToSueOn" value="${e(s.rightToSueOn || "")}"></label>
      <label>Suit filed <input type="date" class="field-input" data-ac-date="suedOn" value="${e(s.suedOn || "")}"></label>
    </div>
    <ul class="ac-steps">${A.checklist(caseData).map(c => `<li class="${c.done ? "is-done" : ""}">${c.done ? "✓" : "○"} ${e(c.text)}</li>`).join("")}</ul>
    <div class="ac-warn">${A.warnings(caseData).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="ac-actions"><button type="button" class="btn" data-ac-draft="timeline">Draft the timeline</button><button type="button" class="btn btn-primary" data-ac-draft="statement">Draft the statement</button></div>
    <p class="field-hint">Deadlines here are federal; state laws can differ. Check with the agency; this is information, not legal advice.</p>`;
};

window.openAgencyCharge = async function openAgencyCharge() {
  const wrap = document.createElement("div");
  wrap.className = "agency-charge";
  const draw = () => renderAgencyCharge(wrap);
  draw();
  const save = fields => { const r = AgencyCharge.set(caseData, fields); if (r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.ac) save({ [t.dataset.ac]: t.value });
    else if (t.dataset.acFlag) save({ [t.dataset.acFlag]: t.checked });
    else if (t.dataset.acDate) save({ [t.dataset.acDate]: t.value });
    else if (t.dataset.acBasis) save({ bases: [...wrap.querySelectorAll("[data-ac-basis]:checked")].map(i => i.dataset.acBasis) });
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-ac-add")) {
      const v = k => wrap.querySelector(`[data-ac-new="${k}"]`).value;
      const r = AgencyCharge.addAct(caseData, { on: v("on"), what: v("what"), who: v("who") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    } else if (b.dataset.acRemove) {
      AgencyCharge.removeAct(caseData, b.dataset.acRemove); saveCaseState(); draw();
    } else if (b.dataset.acDraft) {
      const r = draftAgencyCharge(b.dataset.acDraft);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Job discrimination: the agency charge", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
