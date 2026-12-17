// Function Module: Protective order for stalking or family violence (#715). Case → Protection from abuse or stalking:
// safety resources up top, the kind of order and relationship, incidents picked from the incident journal, the relief
// wanted, the ex parte order, hearing and service dates, and the drafted petition.
window.cpEsc = function cpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.cpOpts = function cpOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), petitioner: ctx.activeRole || "Petitioner",
    labelOf: id => (typeof journalExhibitLabel === "function" ? journalExhibitLabel(id) : id) };
};

window.draftProtectionPetition = function draftProtectionPetition() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = cpOpts();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const heading = "PETITION FOR PROTECTIVE ORDER";
  const title = "Petition for protective order";
  createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${CivilProtection.petitionHtml(caseData, o)}${chrome.signatureBlock(ctx)}`));
  saveCaseState();
  return { title };
};

window.renderCivilProtection = function renderCivilProtection(wrap) {
  const C = CivilProtection, v = C.state(caseData), o = cpOpts(), e = cpEsc;
  const journal = (Array.isArray(caseData.journal) ? caseData.journal : []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const date = (k, label) => `<label>${label} <input type="date" class="field-input" data-cp="${k}" value="${e(v[k])}"></label>`;
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-cp="${k}">${Object.entries(opts).map(([key, d]) => `<option value="${key}"${v[k] === key ? " selected" : ""}>${e(d)}</option>`).join("")}</select></label>`;
  const fits = C.reliefFor(v.kind);
  wrap.innerHTML = `
    <div class="cp-safety" role="note"><strong>Your safety comes first.</strong>
      <ul>${C.resources(o).map(r => `<li>${e(r.label)}: <strong>${e(r.contact)}</strong></li>`).join("")}</ul>
      <p class="field-hint">If someone else can see this computer or your phone, use a device they can't reach, and clear your history afterward.</p></div>
    <div class="cp-fields">
      ${sel("kind", "Kind of order", C.KINDS)}
      ${sel("relationship", "How you know them", { "": "Choose…", ...C.RELATIONSHIPS })}
      <label class="cp-wide">Their name <input class="field-input" data-cp="respondent" value="${e(v.respondent)}" placeholder="Full name, and an address where they can be served"></label>
    </div>
    <h4>What happened (from your incident journal)</h4>
    ${journal.length ? `<div class="cp-incidents">${journal.map(j => `<label><input type="checkbox" data-cp-incident="${e(j.id)}"${v.incidents.includes(j.id) ? " checked" : ""}>
      <span><strong>${e(String(j.at).replace("T", " "))}</strong> ${e(String(j.text).slice(0, 160))}${String(j.text).length > 160 ? "…" : ""}${(j.exhibits || []).length ? ` <span class="cp-att">${j.exhibits.length} attached</span>` : ""}</span></label>`).join("")}</div>`
      : `<p class="field-hint">No incidents yet. <button type="button" class="btn btn-small" data-cp-journal>Open the incident journal</button> and write down each one: when, where, exactly what was said or done, who saw it.</p>`}
    <h4>What you're asking for</h4>
    <div class="cp-relief">${Object.entries(C.RELIEF).map(([k, r]) => `<label class="${fits.includes(k) ? "" : "cp-off"}"><input type="checkbox" data-cp-relief="${k}"${v.relief.includes(k) ? " checked" : ""}> <span>${e(r.label)}${fits.includes(k) ? "" : ' <span class="cp-note">(family violence orders)</span>'}</span></label>`).join("")}</div>
    <h4>Court dates</h4>
    <div class="cp-fields">
      ${date("filedOn", "Petition filed on")}
      ${sel("exParte", "Temporary (ex parte) order", C.EXPARTE)}
      ${date("hearingOn", "Hearing on")}
      ${date("servedOn", "Respondent served on")}
      ${sel("outcome", "Result", C.OUTCOMES)}
      ${date("expiresOn", "Order ends on")}
    </div>
    ${C.warnings(caseData, o).map(t => `<p class="field-hint cp-warn">${e(t)}</p>`).join("")}
    <div class="cp-actions"><button type="button" class="btn btn-primary" data-cp-draft>Draft the petition</button></div>`;
};

window.openCivilProtection = async function openCivilProtection() {
  const wrap = document.createElement("div");
  wrap.className = "civil-protection";
  const draw = () => renderCivilProtection(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.cpIncident) CivilProtection.toggle(caseData, "incidents", t.dataset.cpIncident, t.checked);
    else if (t.dataset.cpRelief) CivilProtection.toggle(caseData, "relief", t.dataset.cpRelief, t.checked);
    else if (t.dataset.cp) CivilProtection.set(caseData, { [t.dataset.cp]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-cp-journal")) { wrap.closest("dialog")?.close(); openIncidentJournal(); }
    else if (btn.hasAttribute("data-cp-draft")) { draftProtectionPetition(); notify("Drafted the petition. Compare it with your court's own form; many courts require theirs.", "success"); }
  });
  await openDialog({ title: "Protection from abuse or stalking", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
