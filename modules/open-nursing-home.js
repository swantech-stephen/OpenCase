// Function Module: Nursing home or assisted living (#846). The resident and facility, incidents, records, reports
// and a discharge notice and its appeal, with drafts. Logic in nursing-home.js.
window.nhEsc = function nhEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the records request ("records"), a complaint to the administrator ("incident"), the state survey agency outline ("survey") or a discharge appeal ("appeal") */
window.draftNursingHomeDoc = function draftNursingHomeDoc(which = "incident") {
  const N = NursingHome;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "records" ? ["letter", "Request for resident records", N.recordsRequestHtml(caseData, { name })]
    : which === "incident" ? ["letter", "Letter to the administrator about care", N.incidentComplaintHtml(caseData, { name })]
    : which === "survey" ? ["brief", "State survey agency complaint outline", N.surveyComplaintHtml(caseData)]
    : which === "appeal" ? ["letter", "Discharge appeal", N.dischargeAppealHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is records, incident, survey or appeal." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderNursingHome = function renderNursingHome(wrap) {
  const N = NursingHome, e = nhEsc, t = N.read(caseData), d = N.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "number" ? ' type="number" min="0"' : ""} class="field-input" data-nh="${k}" value="${e(t[k] || "")}"></label>`;
  wrap.innerHTML = `
    <div class="nh-grid">
      ${inp("resident", "Resident")}${inp("room", "Room")}${inp("facility", "Facility")}${inp("administrator", "Administrator")}
      <label>Type <select class="field-input" data-nh="kind"><option value="">—</option>${Object.entries(N.KINDS).map(([k, l]) => `<option value="${k}"${t.kind === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${inp("admittedOn", "Admitted", "date")}</div>
    <h4>Incidents</h4>
    <ul class="nh-list">${t.incidents.map(x => `<li><span><strong>${e(x.date)}</strong> ${e(N.INCIDENTS[x.kind])}${x.note ? `: ${e(x.note)}` : ""}${x.injury ? ` · injury: ${e(x.injury)}` : ""}${x.toldWho ? ` · told ${e(x.toldWho)}` : ""}${x.photos ? " · photos" : ""}</span><button type="button" class="btn btn-sm" data-nh-remove="${e(x.id)}" aria-label="Remove the ${e(x.date)} incident">Remove</button></li>`).join("") || '<li class="field-hint">No incidents yet.</li>'}</ul>
    <div class="nh-add">
      <input type="date" class="field-input" data-new="date" aria-label="Incident date">
      <select class="field-input" data-new="kind" aria-label="What happened">${Object.entries(N.INCIDENTS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select>
      <input class="field-input nh-span" data-new="note" placeholder="What happened" aria-label="Details">
      <input class="field-input" data-new="injury" placeholder="Injury, if any" aria-label="Injury">
      <input class="field-input" data-new="toldWho" placeholder="Who at the facility was told" aria-label="Who was told">
      <label class="nh-check"><input type="checkbox" data-new="photos" value="yes"> Photos taken</label>
      <button type="button" class="btn" data-nh-add>Add incident</button></div>
    <h4>Requests and reports</h4>
    <div class="nh-grid">${inp("recordsAskedOn", "Records asked for", "date")}${inp("carePlanAskedOn", "Care plan meeting asked for", "date")}${inp("ombudsmanOn", "Ombudsman contacted", "date")}${inp("surveyOn", "State complaint filed", "date")}${inp("apsOn", "APS report", "date")}</div>
    <h4>Discharge or eviction</h4>
    <div class="nh-grid">${inp("dischargeNoticeOn", "Notice dated", "date")}${inp("dischargeOn", "Discharge date on the notice", "date")}${inp("appealDays", "Days to appeal (on the notice)", "number")}${inp("appealedOn", "Appealed on", "date")}${inp("dischargeReason", "Reason given")}</div>
    ${d.recordsBy || d.appealBy || (t.dischargeOn && !t.appealedOn) ? `<p class="nh-total">${[d.recordsBy && `Records due <strong>${e(d.recordsBy)}</strong>`, d.appealBy && !t.appealedOn && `appeal by <strong>${e(d.appealBy)}</strong>`, t.dischargeOn && !t.appealedOn && `appeal before <strong>${e(t.dischargeOn)}</strong> to stay`].filter(Boolean).join(" · ")}</p>` : ""}
    <label class="nh-wide">Notes <textarea class="field-input" data-nh="notes" rows="2">${e(t.notes)}</textarea></label>
    <div class="nh-actions">
      <button type="button" class="btn btn-primary" data-nh-doc="incident">Draft: letter to the administrator</button>
      <button type="button" class="btn" data-nh-doc="records">Draft: records request</button>
      <button type="button" class="btn" data-nh-doc="survey">Draft: state complaint outline</button>
      ${t.dischargeNoticeOn ? '<button type="button" class="btn" data-nh-doc="appeal">Draft: discharge appeal</button>' : ""}
    </div>
    <div class="nh-warn">${N.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openNursingHome = async function openNursingHome() {
  const N = NursingHome, wrap = document.createElement("div");
  wrap.className = "nursing-home";
  const draw = () => renderNursingHome(wrap);
  const done = r => { if (r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.nh) done(N.set(caseData, { [x.dataset.nh]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.nhAdd !== undefined) { const f = {}; wrap.querySelectorAll(".nh-add [data-new]").forEach(i => { f[i.dataset.new] = i.type === "checkbox" ? i.checked : i.value; }); done(N.addIncident(caseData, f)); }
    else if (b.dataset.nhRemove) done(N.removeIncident(caseData, b.dataset.nhRemove));
    else if (b.dataset.nhDoc) { const r = draftNursingHomeDoc(b.dataset.nhDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Nursing home or assisted living", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
