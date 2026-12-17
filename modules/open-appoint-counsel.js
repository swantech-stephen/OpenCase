// Function Module: Ask the court to appoint a lawyer (#710). Case → Ask for a volunteer lawyer: what makes the case
// hard to handle alone, who was contacted and their answer, places to try first, and the drafted motion.
window.acEsc = function acEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.acOpts = function acOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" };
};

window.draftCounselMotion = function draftCounselMotion() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), t = "MOTION FOR APPOINTMENT OF COUNSEL";
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  createDraft("motion", "Motion for appointment of counsel", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${AppointCounsel.motionHtml(caseData, acOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Motion for appointment of counsel" };
};

window.renderAppointCounsel = function renderAppointCounsel(wrap) {
  const A = AppointCounsel, v = A.state(caseData), o = acOpts();
  const sel = (attr, opts, val, label) => `<select class="field-input" ${attr} aria-label="${acEsc(label)}">${Object.entries(opts).map(([k, d]) => `<option value="${k}"${val === k ? " selected" : ""}>${acEsc(d)}</option>`).join("")}</select>`;
  wrap.innerHTML = `
    <p class="field-hint">There's usually no right to a lawyer in a civil case, but the court can ask a volunteer lawyer to take it. Courts weigh how hard the case is against your ability to handle it, and whether you tried to find a lawyer first.</p>
    <h4>Places to try first</h4>
    <ul class="ac-places">${A.places(o.law).map(p => `<li>${acEsc(p)}</li>`).join("")}</ul>
    <h4>What makes the case hard to handle alone</h4>
    <div class="ac-reasons">${Object.entries(A.REASONS).map(([k, d]) => `<label><input type="checkbox" data-ac-reason="${k}"${v.reasons.includes(k) ? " checked" : ""}> ${acEsc(d)}</label>`).join("")}</div>
    <textarea class="field-input ac-details" data-ac="details" placeholder="In your own words: what you tried to do and couldn't" aria-label="Details">${acEsc(v.details)}</textarea>
    <h4>Lawyers and programs you contacted</h4>
    <ul class="ac-contacts">${v.contacts.map((c, i) => `<li><span><strong>${acEsc(c.who)}</strong> · ${acEsc(A.KINDS[c.kind])}${c.on ? ` · ${acEsc(c.on)}` : ""}</span>
      ${sel(`data-ac-answer="${i}"`, A.ANSWERS, c.answer, `Answer from ${c.who}`)}<button type="button" class="btn btn-small" data-ac-remove="${i}" aria-label="Remove ${acEsc(c.who)}">Remove</button></li>`).join("") || `<li class="field-hint">None yet.</li>`}</ul>
    <div class="ac-add">
      <input class="field-input" data-ac-new="who" placeholder="Name of the lawyer or program" aria-label="Who you contacted">
      ${sel('data-ac-new="kind"', A.KINDS, "legalAid", "Kind")}
      <input type="date" class="field-input" data-ac-new="on" aria-label="Date contacted">
      ${sel('data-ac-new="answer"', A.ANSWERS, "", "Their answer")}
      <button type="button" class="btn" data-ac-add>Add</button>
    </div>
    <div class="ac-fields"><label>Motion filed on <input type="date" class="field-input" data-ac="filedOn" value="${acEsc(v.filedOn)}"></label>
      <label>Ruling ${sel('data-ac="outcome"', A.OUTCOMES, v.outcome, "Ruling")}</label></div>
    ${A.warnings(caseData, o).map(t => `<p class="field-hint ac-warn">${acEsc(t)}</p>`).join("")}
    <div class="ac-actions"><button type="button" class="btn btn-primary" data-ac-draft>Draft the motion</button></div>`;
};

window.openAppointCounsel = async function openAppointCounsel() {
  const wrap = document.createElement("div");
  wrap.className = "appoint-counsel";
  const draw = () => renderAppointCounsel(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, A = AppointCounsel;
    if (t.dataset.acReason) A.toggleReason(caseData, t.dataset.acReason, t.checked);
    else if (t.dataset.ac) A.set(caseData, { [t.dataset.ac]: t.value });
    else if (t.dataset.acAnswer != null) A.updateContact(caseData, t.dataset.acAnswer, { answer: t.value });
    else return;
    saveCaseState();
    if (t.dataset.ac !== "details") draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-ac-add")) {
      const val = k => wrap.querySelector(`[data-ac-new="${k}"]`).value;
      const out = AppointCounsel.addContact(caseData, { who: val("who"), kind: val("kind"), on: val("on"), answer: val("answer") });
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.acRemove != null) AppointCounsel.removeContact(caseData, btn.dataset.acRemove);
    else if (btn.hasAttribute("data-ac-draft")) { draftCounselMotion(); notify("Drafted the motion for appointment of counsel.", "success"); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Ask for a volunteer lawyer", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
