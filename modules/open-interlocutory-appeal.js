// Function Module: Ask to appeal a ruling now (#725). After a ruling → Appeal a ruling now: pick the order, the route
// (certified question or injunction), the three certification questions, the two 10-day clocks, and the drafts.
window.iaEsc = function iaEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.iaOpts = function iaOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" };
};

window.draftInterlocutory = function draftInterlocutory(kind = "cert") {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = iaOpts(), I = InterlocutoryAppeal, ga = /^GA$/i.test(o.law);
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const doc = (title, heading, body, { cos = true, sign = true } = {}) => createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${sign ? chrome.signatureBlock(ctx) : ""}${cos ? chrome.certificateOfService(ctx, heading) : ""}`));
  if (kind === "petition") {
    const title = ga ? "Application for interlocutory appeal" : "Petition for permission to appeal";
    doc(title, title.toUpperCase(), I.petitionHtml(caseData, o));
    saveCaseState();
    return { title };
  }
  const title = ga ? "Motion for certificate of immediate review" : "Motion to certify order for interlocutory appeal";
  doc(title, title.toUpperCase(), I.certMotionHtml(caseData, o));
  doc(ga ? "Proposed certificate of immediate review" : "Proposed order certifying interlocutory appeal", ga ? "CERTIFICATE OF IMMEDIATE REVIEW" : "ORDER CERTIFYING INTERLOCUTORY APPEAL", I.certificateHtml(caseData, o), { cos: false, sign: false });
  saveCaseState();
  return { title };
};

window.renderInterlocutory = function renderInterlocutory(wrap) {
  const I = InterlocutoryAppeal, v = I.state(caseData), o = iaOpts(), e = iaEsc, d = I.dates(caseData, o), ga = /^GA$/i.test(o.law);
  const orders = (Array.isArray(caseData.rulings) ? caseData.rulings : []).filter(r => r.kind !== "judgment");
  const date = (k, label) => `<label>${label} <input type="date" class="field-input" data-ia="${k}" value="${e(v[k])}"></label>`;
  const fit = I.fit(caseData);
  wrap.innerHTML = `
    <p class="field-hint">Most rulings can only be appealed after the case ends. A few can go up now: an order the judge certifies for immediate review, and orders on injunctions. Courts allow this rarely.</p>
    <div class="ia-fields">
      ${orders.length ? `<label>Ruling <select class="field-input" data-ia="rulingId"><option value="">Type it in instead…</option>${orders.map(r => `<option value="${e(r.id)}"${v.rulingId === r.id ? " selected" : ""}>${e(r.title || "Order")}${r.enteredOn ? ` (${e(r.enteredOn)})` : ""}</option>`).join("")}</select></label>` : ""}
      <label>Order <input class="field-input" data-ia="title" value="${e(v.title)}" placeholder="e.g. Order denying motion to dismiss"></label>
      ${date("enteredOn", "Entered on")}
      <label>Kind <select class="field-input" data-ia="route">${Object.entries(I.ROUTES).map(([k, t]) => `<option value="${k}"${v.route === k ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>
    </div>
    ${v.route === "certified" ? `
    <label class="ia-q">The legal question <textarea class="field-input" data-ia="question" placeholder="One sentence the appeals court could answer yes or no">${e(v.question)}</textarea></label>
    <h4>What the court looks for <span class="ia-fit ia-${fit}">${fit === "strong" ? "All three met" : fit === "weak" ? "Unlikely" : "Not sure yet"}</span></h4>
    <div class="ia-questions">${I.QUESTIONS.map(q => `<label><span>${e(q.text)}</span><select class="field-input" data-ia-answer="${q.key}">${Object.entries(I.ANSWERS).map(([k, t]) => `<option value="${k}"${v.answers[q.key] === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>`).join("")}</div>
    <h4>Dates</h4>
    <div class="ia-fields">
      ${date("certAskedOn", "Asked the judge on")}${date("certifiedOn", ga ? "Certificate signed on" : "Certified on")}
      ${date("petitionFiledOn", ga ? "Application filed on" : "Petition filed on")}
      <label>Result <select class="field-input" data-ia="outcome">${Object.entries(I.OUTCOMES).map(([k, t]) => `<option value="${k}"${v.outcome === k ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>
    </div>
    <ul class="ia-clocks">${d.certificateBy ? `<li>Certificate must be signed by <strong>${e(d.certificateBy)}</strong></li>` : ""}${d.petitionBy ? `<li>${ga ? "Application" : "Petition"} due <strong>${e(d.petitionBy)}</strong></li>` : ""}</ul>` : ""}
    ${I.warnings(caseData, o).map(t => `<p class="field-hint ia-warn">${e(t)}</p>`).join("")}
    ${v.route === "certified" ? `<div class="ia-actions"><button type="button" class="btn btn-primary" data-ia-draft="cert">Draft the motion to certify</button>
      <button type="button" class="btn" data-ia-draft="petition">Draft the ${ga ? "application" : "petition"}</button></div>` : `<div class="ia-actions"><button type="button" class="btn btn-primary" data-ia-appeal>Open Appeal</button></div>`}`;
};

window.openInterlocutory = async function openInterlocutory() {
  const wrap = document.createElement("div");
  wrap.className = "interlocutory";
  const draw = () => renderInterlocutory(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.iaAnswer) InterlocutoryAppeal.set(caseData, { answers: { [t.dataset.iaAnswer]: t.value } });
    else if (t.dataset.ia) InterlocutoryAppeal.set(caseData, { [t.dataset.ia]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.iaDraft) { const r = draftInterlocutory(btn.dataset.iaDraft); notify(`Drafted: ${r.title}`, "success"); }
    else if (btn.hasAttribute("data-ia-appeal")) { wrap.closest("dialog")?.close(); openAppeal(); }
  });
  await openDialog({ title: "Appeal a ruling now", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
