// Function Module: Police misconduct (#870). The incident, the officers, injuries, video, the steps taken, dates and
// drafts. Logic in police-misconduct.js.
window.pmcEsc = function pmcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the complaint ("complaint"), the records request ("records") or the preservation demand ("preserve") */
window.draftPoliceMisconductDoc = function draftPoliceMisconductDoc(which = "complaint") {
  const P = PoliceMisconduct;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "complaint" ? ["Complaint about officer conduct", P.complaintHtml(caseData, { name })]
    : which === "records" ? ["Public records request: police reports and video", P.recordsHtml(caseData, { name })]
    : which === "preserve" ? ["Demand to preserve police video and records", P.preservationHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is complaint, records or preserve." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderPoliceMisconduct = function renderPoliceMisconduct(wrap) {
  const P = PoliceMisconduct, e = pmcEsc, t = P.read(caseData), d = P.dates(caseData), pr = P.period(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "number" ? ' type="number" min="0" max="10" step="0.5"' : ""} class="field-input" data-pmc="${k}" value="${e(k === "piYears" ? (t.piYears || "") : t[k])}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-pmc="${k}"><option value="">—</option>${Object.entries(map).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const chk = (k, label) => `<label class="pmc-check"><input type="checkbox" data-pmc="${k}"${t[k] ? " checked" : ""}> ${e(label)}</label>`;
  const area = (k, label, rows = 3) => `<label class="pmc-wide">${label} <textarea class="field-input" rows="${rows}" data-pmc="${k}">${e(t[k])}</textarea></label>`;
  wrap.innerHTML = `
    ${d.limitBy ? `<p class="pmc-due">Usual time limit for a civil rights claim: ${e(d.limitBy)}</p>` : ""}
    <div class="pmc-grid">${inp("happenedOn", "Date", "date")}${inp("place", "Place")}${inp("agency", "Agency (department or sheriff's office)")}${sel("agencyKind", "Kind of agency", P.AGENCY)}</div>
    <div class="pmc-checks">${Object.entries(P.WHAT).map(([k, l]) => chk(k, l)).join("")}</div>
    ${area("narrative", "What happened, in order")}
    <h4>Officers</h4>
    <ul class="pmc-list">${t.officers.map(o => `<li><span><strong>${e(o.name || "Name unknown")}</strong>${o.badge ? ` · badge ${e(o.badge)}` : ""}${o.car ? ` · car ${e(o.car)}` : ""}${o.did ? ` · ${e(o.did)}` : ""}</span><button type="button" class="btn btn-sm" data-pmc-remove="${e(o.id)}" aria-label="Remove officer ${e(o.name || o.badge)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet. Add each officer, even with only a badge or car number.</li>'}</ul>
    <div class="pmc-add">
      <input class="field-input" data-new="name" placeholder="Name" aria-label="Officer name">
      <input class="field-input" data-new="badge" placeholder="Badge" aria-label="Badge number">
      <input class="field-input" data-new="car" placeholder="Car" aria-label="Car number">
      <input class="field-input" data-new="did" placeholder="What this officer did" aria-label="What this officer did">
      <button type="button" class="btn" data-pmc-add>Add officer</button></div>
    <h4>Injuries, witnesses and video</h4>
    <div class="pmc-checks">${chk("injured", "I was injured")}${chk("photos", "Injuries photographed")}</div>
    ${t.injured ? `<div class="pmc-grid">${inp("injuries", "Injuries")}${inp("medicalOn", "Medical care on", "date")}</div>` : ""}
    ${area("witnesses", "Witnesses (names and how to reach them)", 2)}
    <div class="pmc-checks"><span class="field-hint">Video that may exist:</span>${Object.entries(P.VIDEO).map(([k, l]) => chk(k, l)).join("")}</div>
    <h4>Steps taken</h4>
    <div class="pmc-grid">${sel("charged", "Criminal charges", P.CHARGED)}${sel("complaintTo", "Complaint to", P.COMPLAINT_TO)}${inp("complaintFiledOn", "Complaint filed", "date")}${inp("complaintNumber", "Complaint number")}
      ${inp("recordsRequestedOn", "Records requested", "date")}${inp("preservationSentOn", "Preservation demand sent", "date")}${inp("piYears", `Personal injury time limit (years)${pr.years && !pr.typed ? `: ${pr.years} on file` : ""}`, "number")}</div>
    <div class="pmc-actions">
      <button type="button" class="btn btn-primary" data-pmc-doc="complaint">Draft: complaint to internal affairs</button>
      <button type="button" class="btn" data-pmc-doc="records">Draft: records request for reports and video</button>
      <button type="button" class="btn" data-pmc-doc="preserve">Draft: preservation demand</button>
      <button type="button" class="btn-link" data-pmc-open="records">Records requests</button>
      <button type="button" class="btn-link" data-pmc-open="preserve">Preservation letters</button>
      <button type="button" class="btn-link" data-pmc-open="claim">Claim against a government</button>
    </div>
    <div class="pmc-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPoliceMisconduct = async function openPoliceMisconduct() {
  const P = PoliceMisconduct, wrap = document.createElement("div");
  wrap.className = "police-misconduct";
  const draw = () => renderPoliceMisconduct(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.pmc) done(P.set(caseData, { [x.dataset.pmc]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.pmcDoc) { const r = draftPoliceMisconductDoc(b.dataset.pmcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("pmcAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".pmc-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(P.addOfficer(caseData, f)); }
    else if (b.dataset.pmcRemove) done(P.removeOfficer(caseData, b.dataset.pmcRemove));
    else if (b.dataset.pmcOpen) {
      wrap.closest("dialog")?.close();
      ({ records: () => openRecordsRequests?.(), preserve: () => openPreservationLetters?.(), claim: () => openPresuitNotices?.() })[b.dataset.pmcOpen]();
    }
  });
  await openDialog({ title: "Police misconduct", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
