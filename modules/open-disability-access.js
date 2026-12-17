// Function Module: Disability access (#902). The place, the barrier or need, what was asked and answered, which law
// usually applies, the complaint and lawsuit time limits, and drafts. Logic in disability-access.js.
window.daxEsc = function daxEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the request ("request"), a follow-up ("followup"), the agency complaint ("complaint") or a court ADA request ("court") */
window.draftDisabilityAccessDoc = function draftDisabilityAccessDoc(which = "request") {
  const D = DisabilityAccess;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "request" ? ["Disability access request", D.requestHtml(caseData, { name })]
    : which === "followup" ? ["Follow-up on disability access request", D.followupHtml(caseData, { name })]
    : which === "complaint" ? ["Disability access complaint summary", D.complaintHtml(caseData, { name })]
    : which === "court" ? ["Request to the court's ADA coordinator", D.courtHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is request, followup, complaint or court." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderDisabilityAccess = function renderDisabilityAccess(wrap) {
  const D = DisabilityAccess, e = daxEsc, t = D.read(caseData), L = D.law(caseData), d = D.dates(caseData);
  const inp = (k, label, type = "text") => `<label${type === "wide" ? ' class="dax-span"' : ""}>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-dax="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, label, map) => `<label class="dax-span">${label} <select class="field-input" data-dax="${k}"><option value="">—</option>${Object.entries(map).map(([o, l]) => `<option value="${o}"${t[k] === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="dax-first">The place and what happened</h4>
    <div class="dax-grid">${sel("placeKind", "What kind of place", D.PLACE)}${inp("place", "Name")}${inp("address", "Address or website")}
      ${inp("state", "State (two letters)")}${inp("firstOn", "When it happened", "date")}${sel("need", "The problem", D.NEED)}
      <label class="dax-span">What you need, in your words <textarea class="field-input" rows="3" data-dax="describe">${e(t.describe)}</textarea></label>
      ${t.need === "barrier" ? inp("measurements", "Measurements (step height, door width, slope)", "wide") : ""}</div>
    ${L ? `<p class="field-hint">Usually: <strong>${e(L.law)}</strong> (${e(L.cite)}). Complaints: ${e(L.agency)}.</p>` : ""}
    ${d.complaintBy || d.limitBy ? `<ul class="dax-dates">${d.complaintBy ? `<li>Agency complaint by <strong>${e(d.complaintBy)}</strong> (${D.COMPLAINT_DAYS} days)</li>` : ""}${d.limitBy ? `<li>Lawsuit time limit about <strong>${e(d.limitBy)}</strong> (${e(d.years)} years, ${e(d.cite)})</li>` : ""}</ul>` : ""}
    <h4>Who you asked and what they said</h4>
    ${t.events.length ? `<ul class="dax-list">${t.events.map(x => `<li>${e(x.date)} · ${e(D.EVENT[x.kind])}${x.who ? ` · ${e(x.who)}` : ""}${x.said ? ` · ${e(x.said)}` : ""} <button type="button" class="btn btn-sm" data-dax-remove="${e(x.id)}" aria-label="Remove entry on ${e(x.date)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="dax-add">
      <input type="date" class="field-input" data-new="date" aria-label="Date">
      <select class="field-input" data-new="kind" aria-label="What happened">${Object.entries(D.EVENT).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-new="who" placeholder="Who (name or title)" aria-label="Who">
      <input class="field-input" data-new="said" placeholder="What they said" aria-label="What they said">
      <button type="button" class="btn" data-dax-add>Add</button></div>
    <div class="dax-actions">
      <button type="button" class="btn btn-primary" data-dax-doc="request">Draft: request</button>
      <button type="button" class="btn" data-dax-doc="followup">Draft: follow-up</button>
      <button type="button" class="btn" data-dax-doc="complaint">Draft: agency complaint</button>
      ${t.placeKind === "court" ? '<button type="button" class="btn" data-dax-doc="court">Draft: court ADA request</button>' : ""}</div>
    <div class="dax-links">
      ${t.placeKind === "court" ? '<button type="button" class="btn-link" data-dax-open="court">Interpreter and accessibility requests</button>' : ""}
      <button type="button" class="btn-link" data-dax-open="housing">Fair housing</button>
      <button type="button" class="btn-link" data-dax-open="job">Job discrimination charge</button></div>
    <div class="dax-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDisabilityAccess = async function openDisabilityAccess() {
  const D = DisabilityAccess, wrap = document.createElement("div");
  wrap.className = "disability-access";
  const draw = () => renderDisabilityAccess(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.dax) done(D.set(caseData, { [x.dataset.dax]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("daxAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".dax-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(D.addEvent(caseData, f)); }
    else if (b.dataset.daxRemove) done(D.removeEvent(caseData, b.dataset.daxRemove));
    else if (b.dataset.daxDoc) { const r = draftDisabilityAccessDoc(b.dataset.daxDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.daxOpen) { wrap.closest("dialog")?.close(); ({ court: () => openCourtAccess?.(), housing: () => openFairHousing?.(), job: () => openAgencyCharge?.() })[b.dataset.daxOpen]?.(); }
  });
  await openDialog({ title: "Disability access", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
