// Function Module: Fair housing (#844). The provider, the protected basis, a dated timeline, accommodation requests and
// answers, the HUD and lawsuit windows, and drafts. Logic in fair-housing.js.
window.fhEsc = function fhEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an accommodation request ("request"), a follow-up ("followup"), the HUD outline ("hud") or a retaliation note ("retaliation") */
window.draftFairHousingDoc = function draftFairHousingDoc(which = "hud", accId = "") {
  const F = FairHousing;
  const name = getDocumentContext?.().activeParty?.name || "";
  if ((which === "request" || which === "followup") && !F.read(caseData).accommodations.length) return { error: "Add the accommodation or modification request first." };
  const [kind, title, html] = which === "request" ? ["letter", "Reasonable accommodation request", F.accommodationRequestHtml(caseData, accId, { name })]
    : which === "followup" ? ["letter", "Accommodation request follow-up", F.followUpHtml(caseData, accId, { name })]
    : which === "hud" ? ["brief", "Housing discrimination complaint outline", F.hudOutlineHtml(caseData)]
    : which === "retaliation" ? ["brief", "Retaliation timeline", F.retaliationNoteHtml(caseData)] : [];
  if (!title) return { error: "Document is request, followup, hud or retaliation." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderFairHousing = function renderFairHousing(wrap) {
  const F = FairHousing, e = fhEsc, t = F.read(caseData), d = F.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-fh="${k}" value="${e(t[k])}"></label>`;
  const answerOpts = cur => Object.entries(F.ANSWERS).map(([k, l]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(l)}</option>`).join("");
  wrap.innerHTML = `
    <div class="fh-grid">
      ${inp("provider", "Landlord, seller, lender or insurer")}${inp("address", "Property address")}
      <label>Housing <select class="field-input" data-fh="kind"><option value="">—</option>${Object.entries(F.KINDS).map(([k, l]) => `<option value="${k}"${t.kind === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${inp("lastActOn", "Last act (if not in the timeline)", "date")}${inp("hudOn", "HUD complaint filed", "date")}${inp("stateAgencyOn", "State or local complaint filed", "date")}</div>
    <fieldset class="fh-bases"><legend>Because of</legend>${Object.entries(F.BASES).map(([k, l]) => `<label><input type="checkbox" data-fh-basis="${k}"${t.bases.includes(k) ? " checked" : ""}> ${e(l)}</label>`).join("")}
      <label class="fh-wide">Other (state or local) <input class="field-input" data-fh="otherBasis" value="${e(t.otherBasis)}" placeholder="Source of income, age, marital status…"></label></fieldset>
    <label class="fh-wide">What happened <textarea class="field-input" data-fh="summary" rows="2">${e(t.summary)}</textarea></label>
    <h4>Timeline</h4>
    <ul class="fh-list">${t.events.map(x => `<li><span><strong>${e(x.date)}</strong> ${e(x.note)}${x.witness ? ` <em>(witness: ${e(x.witness)})</em>` : ""}</span><button type="button" class="btn btn-sm" data-fh-remove-event="${e(x.id)}" aria-label="Remove the ${e(x.date)} event">Remove</button></li>`).join("") || '<li class="field-hint">No events yet.</li>'}</ul>
    <div class="fh-add" data-fh-group="event">
      <input type="date" class="field-input" data-new="date" aria-label="Event date">
      <input class="field-input" data-new="witness" placeholder="Witness (optional)" aria-label="Witness">
      <input class="field-input fh-span" data-new="note" placeholder="What was said or done" aria-label="What happened">
      <button type="button" class="btn" data-fh-add="event">Add event</button></div>
    <h4>Accommodation and modification requests</h4>
    <ul class="fh-list">${t.accommodations.map(a => `<li><span><strong>${e(a.what)}</strong>${a.askedOn ? ` · asked ${e(a.askedOn)}` : ""}${a.need ? ` · ${e(a.need)}` : ""}</span>
      <span class="fh-row-actions"><select class="field-input" data-fh-acc="${e(a.id)}" data-field="answer" aria-label="Answer to ${e(a.what)}">${answerOpts(a.answer)}</select>
      <label class="fh-mini">Answered <input type="date" class="field-input" data-fh-acc="${e(a.id)}" data-field="answeredOn" value="${e(a.answeredOn)}"></label>
      <button type="button" class="btn btn-sm" data-fh-doc="request" data-acc="${e(a.id)}">Draft request</button>
      ${a.answer === "pending" ? `<button type="button" class="btn btn-sm" data-fh-doc="followup" data-acc="${e(a.id)}">Draft follow-up</button>` : ""}
      <button type="button" class="btn btn-sm" data-fh-remove-acc="${e(a.id)}" aria-label="Remove ${e(a.what)}">Remove</button></span></li>`).join("") || '<li class="field-hint">None yet. For a disability: an assistance animal, a parking space, a transfer, a ramp, grab bars.</li>'}</ul>
    <div class="fh-add" data-fh-group="acc">
      <input class="field-input fh-span" data-new="what" placeholder="What you asked for" aria-label="What you asked for">
      <select class="field-input" data-new="type" aria-label="Type">${Object.entries(F.TYPES).map(([k, l]) => `<option value="${k}">${e(l.split(" (")[0])}</option>`).join("")}</select>
      <input type="date" class="field-input" data-new="askedOn" aria-label="Asked on">
      <input class="field-input fh-span" data-new="need" placeholder="Why you need it (no diagnosis needed)" aria-label="Why you need it">
      <button type="button" class="btn" data-fh-add="acc">Add request</button></div>
    <h4>Retaliation</h4>
    <div class="fh-grid">${inp("retaliationOn", "Date", "date")}${inp("retaliationNote", "What happened")}</div>
    ${d.lastAct ? `<p class="fh-total">Last act ${e(d.lastAct)} · HUD by <strong>${e(d.hudBy)}</strong> · lawsuit by <strong>${e(d.suitBy)}</strong></p>` : ""}
    <div class="fh-actions">
      <button type="button" class="btn btn-primary" data-fh-doc="hud">Draft: complaint outline</button>
      <button type="button" class="btn" data-fh-doc="retaliation">Draft: retaliation timeline</button>
    </div>
    <div class="fh-warn">${F.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openFairHousing = async function openFairHousing() {
  const F = FairHousing, wrap = document.createElement("div");
  wrap.className = "fair-housing";
  const draw = () => renderFairHousing(wrap);
  const done = r => { if (r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.fh) done(F.set(caseData, { [x.dataset.fh]: x.value }));
    else if (x.dataset.fhBasis) done(F.toggleBasis(caseData, x.dataset.fhBasis));
    else if (x.dataset.fhAcc) done(F.updateAccommodation(caseData, x.dataset.fhAcc, { [x.dataset.field]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.fhAdd) {
      const f = {}; wrap.querySelectorAll(`[data-fh-group="${b.dataset.fhAdd}"] [data-new]`).forEach(i => { f[i.dataset.new] = i.value; });
      done(b.dataset.fhAdd === "event" ? F.addEvent(caseData, f) : F.addAccommodation(caseData, f));
    }
    else if (b.dataset.fhRemoveEvent) done(F.removeEvent(caseData, b.dataset.fhRemoveEvent));
    else if (b.dataset.fhRemoveAcc) done(F.removeAccommodation(caseData, b.dataset.fhRemoveAcc));
    else if (b.dataset.fhDoc) { const r = draftFairHousingDoc(b.dataset.fhDoc, b.dataset.acc || ""); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Fair housing", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
