// Function Module: Health insurance denial (#860). The plan, what was denied, the appeal and its dates, the next step,
// and drafts. Logic in health-appeal.js.

/** Drafts the claim file request ("file"), the appeal ("appeal") or the external review request ("external") */
window.draftHealthAppealDoc = function draftHealthAppealDoc(which = "appeal") {
  const H = HealthAppeal;
  const name = getDocumentContext?.().activeParty?.name || "";
  const t = H.read(caseData);
  const [title, html] = which === "file" ? ["Request for the health plan's claim file", H.fileRequestHtml(caseData, { name })]
    : which === "appeal" ? [t.urgent ? "Expedited appeal of health plan denial" : "Appeal of health plan denial", H.appealHtml(caseData, { name })]
    : which === "external" ? ["Request for review of health plan denial", H.externalReviewHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is file, appeal or external." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Starts (or, after asking, replaces) the health appeal with a denied EOB line's claim, service and reason, then opens it */
window.startHealthAppealFromDenial = async function startHealthAppealFromDenial(denial, { ask = true } = {}) {
  const f = MedBillRead.appealFields(denial), old = HealthAppeal.read(caseData);
  if (ask && old.item && old.item !== f.item) {
    const ok = await confirmDialog({ title: "Replace the health appeal?", message: `The health appeal is about ${old.item}. Start it over for ${f.item}?`, confirmLabel: "Start over" });
    if (!ok) return { cancelled: true };
  }
  const r = HealthAppeal.set(caseData, f);
  if (r.error) return r;
  saveCaseState();
  if (ask) openHealthAppeal();
  return r;
};

window.renderHealthAppeal = function renderHealthAppeal(wrap) {
  const H = HealthAppeal, e = esc, t = H.read(caseData), d = H.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-hap="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-hap="${k}"><option value="">—</option>${Object.entries(map).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(typeof l === "string" ? l : l.label)}</option>`).join("")}</select></label>`;
  const due = !t.internalFiledOn ? d.appealBy : d.answerBy ? "" : (t.internalResult === "denied" && !t.externalFiledOn ? d.nextBy : "");
  wrap.innerHTML = `
    ${due ? `<p class="hap-due">${t.internalFiledOn ? "Ask for the next review by" : "Appeal by"} ${e(due)}</p>` : ""}
    <div class="hap-grid">
      ${sel("planKind", "Kind of plan", H.PLANS)}${inp("plan", "Plan name")}${inp("memberId", "Member ID")}
      ${sel("request", "What was denied", H.REQUESTS)}${inp("item", "Treatment, drug or claim")}${inp("provider", "Doctor or provider")}
      ${inp("denialOn", "Denial letter dated", "date")}</div>
    <label class="hap-wide">The plan's reason (from the letter) <textarea class="field-input" rows="2" data-hap="reason">${e(t.reason)}</textarea></label>
    <label class="hap-check"><input type="checkbox" data-hap="urgent"${t.urgent ? " checked" : ""}> Urgent: waiting could seriously harm my health</label>
    <h4>The appeal</h4>
    <div class="hap-grid">
      ${inp("fileAskedOn", "Asked for the claim file", "date")}${inp("doctorLetterOn", "Doctor's letter received", "date")}${inp("internalFiledOn", "Appeal sent", "date")}
      ${inp("internalDecisionOn", "Plan decided on", "date")}${sel("internalResult", "Plan's decision", H.RESULTS)}
      ${t.internalResult === "denied" ? `${inp("externalFiledOn", "Next review asked for", "date")}${sel("externalResult", "Review decision", H.RESULTS)}` : ""}</div>
    <ul class="hap-dates">${d.appealBy ? `<li><span>Appeal by</span> <strong>${e(d.appealBy)}</strong></li>` : ""}${d.keepServiceBy ? `<li><span>To keep the service during the appeal, ask by</span> <strong>${e(d.keepServiceBy)}</strong></li>` : ""}${d.answerBy ? `<li><span>Plan should decide by</span> <strong>${e(d.answerBy)}</strong></li>` : ""}${d.nextBy ? `<li><span>Next review by</span> <strong>${e(d.nextBy)}</strong></li>` : ""}</ul>
    <details class="hap-options"><summary>What to ask your doctor's letter to cover</summary><ul>
      <li>Your diagnosis and how it affects you</li><li>Why this treatment or drug is medically necessary for you</li>
      <li>What else was tried and why it didn't work or can't be used</li><li>An answer to the plan's stated reason, citing medical guidelines where possible</li>
      <li>If urgent: that waiting could seriously jeopardize your health</li></ul></details>
    <div class="hap-actions">
      <button type="button" class="btn" data-hap-doc="file">Draft: ask for the claim file</button>
      <button type="button" class="btn btn-primary" data-hap-doc="appeal">Draft: appeal letter</button>
      ${t.internalResult === "denied" ? '<button type="button" class="btn" data-hap-doc="external">Draft: next review request</button>' : ""}
      <button type="button" class="btn-link" data-hap-open="medical">Billing problem instead? Medical bills</button>
    </div>
    <div class="hap-warn">${H.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openHealthAppeal = async function openHealthAppeal() {
  const H = HealthAppeal, wrap = document.createElement("div");
  wrap.className = "health-appeal";
  const draw = () => renderHealthAppeal(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.hap) done(H.set(caseData, { [x.dataset.hap]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.hapDoc) { const r = draftHealthAppealDoc(b.dataset.hapDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.hapOpen === "medical") { wrap.closest("dialog")?.close(); openMedicalBills?.(); }
  });
  await openDialog({ title: "Health insurance denial", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
