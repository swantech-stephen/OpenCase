// Function Module: Medical records paperwork on a subpoena (#646). A health provider usually won't release
// records on a bare subpoena: this panel, under a subpoena to a hospital, doctor or pharmacy, picks the HIPAA
// route, tracks the patient's objection period or the protective order, and drafts each paper.
window.mrLaw = function mrLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) === "GA" ? "GA" : "US"; };
window.mrToday = function mrToday() { return new Date().toISOString().slice(0, 10); };

/** Saves the medical-records fields on a subpoena; returns { medical, status } or { error } */
window.saveMedicalRecords = function saveMedicalRecords(id, fields = {}) {
  const s = Subpoenas.find(caseData, id);
  if (!s) return { error: `No subpoena ${id}.` };
  const medical = MedicalRecords.set(s, fields);
  saveCaseState();
  return { medical, status: MedicalRecords.status(s, mrToday()) };
};

/** Drafts the papers for the subpoena's route; which = "all" or one of authorization, notice, assurance, qpo, certification */
window.draftMedicalRecords = function draftMedicalRecords(id, which = "all") {
  const s = Subpoenas.find(caseData, id);
  if (!s) return { error: `No subpoena ${id}.` };
  const m = s.medical || {};
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const caseName = [ctx.plaintiff, ctx.defendant].filter(Boolean).join(" v. ");
  const sender = ctx.activeParty || "";
  const letter = inner => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${inner}</div>`;
  const court = (type, title, body) => `<div data-template="${type}" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}</div>`;
  const papers = {
    authorization: () => createDraft("hipaa-authorization", `HIPAA Authorization (${s.id})`, MedicalRecords.authorizationHtml(s, { requester: sender, caseName })),
    notice: () => createDraft("hipaa-notice", `Notice to Patient (${s.id})`, letter(MedicalRecords.noticeHtml(s, { sender, caseName, court: ctx.court }))),
    assurance: () => createDraft("hipaa-assurance", `Written Assurance (${s.id})`, letter(MedicalRecords.assuranceHtml(s, { sender }))),
    qpo: () => createDraft("hipaa-qpo", `Proposed Qualified Protective Order (${s.id})`, court("hipaa-qpo", "[PROPOSED] QUALIFIED PROTECTIVE ORDER", MedicalRecords.qpoHtml(s, { parties: "The parties" }))),
    certification: () => createDraft("custodian-certification", `Custodian Certification (${s.id})`, letter(MedicalRecords.certificationHtml(s, { law: mrLaw() })))
  };
  const byRoute = { authorization: ["authorization", "certification"], notice: ["notice", "assurance", "certification"], qpo: ["qpo", "certification"] };
  const list = which === "all" ? byRoute[m.route] || [] : papers[which] ? [which] : [];
  if (!list.length) return { error: m.route ? `Unknown paper "${which}".` : "Choose a route first: authorization, notice or qpo." };
  list.forEach(k => papers[k]());
  saveCaseState();
  renderAll?.();
  return { drafted: list };
};

/** The panel's HTML for one subpoena (empty unless it looks like a health provider or already has a route) */
window.medicalRecordsPanelHtml = function medicalRecordsPanelHtml(s) {
  if (!s || (!s.medical && !MedicalRecords.isHealthProvider(s.recipient))) return "";
  const m = s.medical || {};
  const st = MedicalRecords.status(s, mrToday());
  const e = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
  const date = (name, label) => `<label>${label} <input class="field-input" type="date" name="${name}" value="${e(m[name])}"></label>`;
  return `<details class="mr-panel"${s.medical ? " open" : ""}><summary class="btn btn-sm mr-toggle">Medical records paperwork (HIPAA)</summary>
    <div class="mr-body" data-id="${e(s.id)}">
      <p class="mr-status mr-${e(st.state)}">${e(st.text)}</p>
      <fieldset class="mr-routes"><legend>How to get past HIPAA</legend>${Object.entries(MedicalRecords.ROUTES).map(([id, r]) => `<label class="mr-route"><input type="radio" name="route" value="${id}"${m.route === id ? " checked" : ""}> <span><strong>${e(r.label)}</strong> <small>${e(r.cite)}</small><br><small>${e(r.when)}</small></span></label>`).join("")}</fieldset>
      <div class="mr-fields">
        <label>Patient <input class="field-input" name="patient" value="${e(m.patient)}"></label>
        ${date("dob", "Date of birth")}${date("from", "Records from")}${date("to", "Records to")}
        ${m.route === "notice" ? `${date("noticeSentOn", "Notice sent to patient")}<label>Days to object <input class="field-input" type="number" min="1" max="60" name="objectDays" value="${e(m.objectDays || 14)}"></label><label>Objection (if any) <input class="field-input" name="objection" value="${e(m.objection)}"></label>` : ""}
        ${m.route === "qpo" ? date("qpoEnteredOn", "Order entered") : ""}
        ${date("sentOn", "Sent to provider")}${date("receivedOn", "Records received")}
      </div>
      <div class="sp-actions"><button type="button" class="btn btn-sm mr-save">Save</button><button type="button" class="btn btn-primary btn-sm mr-draft"${m.route ? "" : " disabled"}>Draft the papers</button></div>
      <p class="field-hint">Drafts are a starting point to review and complete. They don't replace a provider's own authorization form if it asks for one.</p>
    </div></details>`;
};

/** Handles clicks inside a panel; returns true when it did something (the caller then redraws) */
window.handleMedicalRecordsClick = function handleMedicalRecordsClick(ev) {
  const body = ev.target.closest(".mr-body");
  if (!body) return false;
  const id = body.dataset.id;
  const fields = () => {
    const out = {};
    body.querySelectorAll("[name]").forEach(el => { if (el.type === "radio") { if (el.checked) out.route = el.value; } else out[el.name] = el.value; });
    return out;
  };
  if (ev.target.closest(".mr-save")) {
    const out = saveMedicalRecords(id, fields());
    if (out.error) notify(out.error, "error");
    return true;
  }
  if (ev.target.closest(".mr-draft")) {
    saveMedicalRecords(id, fields());
    const out = draftMedicalRecords(id);
    if (out.error) notify(out.error, "error");
    else notify(`Drafted ${out.drafted.length} paper${out.drafted.length === 1 ? "" : "s"} under Drafts.`, "info");
    return true;
  }
  return false;
};

/** Choosing a route redraws the panel so the route's own fields show */
window.handleMedicalRecordsChange = function handleMedicalRecordsChange(ev) {
  if (!ev.target.matches(".mr-body input[name=route]")) return false;
  saveMedicalRecords(ev.target.closest(".mr-body").dataset.id, { route: ev.target.value });
  return true;
};
