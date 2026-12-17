// Function Module: Register a judgment from another court (#727). After winning → Register a judgment elsewhere:
// which route (federal district or another state), the judgment, the names and addresses, the checklist and dates,
// then the affidavit and notice (or the federal request). Hands off to Collect a judgment once it's registered.
window.rjEsc = function rjEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.rjOpts = function rjOpts() {
  const ctx = getDocumentContext();
  return { party: ctx.activeRole || "Plaintiff", name: ctx.activeParty || "[Name]" };
};

window.draftRegisterJudgment = function draftRegisterJudgment() {
  const R = RegisterJudgment, v = R.state(caseData), ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = rjOpts();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const head = h => `<p style="text-align: center;"><strong>${rjEsc(v.into || "[COURT WHERE YOU ARE REGISTERING]").toUpperCase()}</strong></p>${chrome.titleBlock(h)}`;
  const doc = (title, heading, body) => createDraft("motion", title, wrap(`${head(heading)}${body}`));
  let first;
  if (v.route === "federal") first = doc("Request to register judgment in another district", "REQUEST TO REGISTER JUDGMENT FROM ANOTHER DISTRICT", R.federalRequestHtml(caseData, o));
  else {
    first = doc("Affidavit for filing a foreign judgment", "AFFIDAVIT OF JUDGMENT CREDITOR", R.affidavitHtml(caseData, o));
    doc("Notice of filing foreign judgment", "NOTICE OF FILING OF FOREIGN JUDGMENT", R.noticeHtml(caseData, o));
  }
  saveCaseState();
  return { title: v.route === "federal" ? "Request to register judgment in another district" : "Affidavit for filing a foreign judgment", id: first && first.id };
};

window.renderRegisterJudgment = function renderRegisterJudgment(wrap) {
  const R = RegisterJudgment, v = R.state(caseData), d = R.dates(caseData), e = rjEsc;
  const inp = (k, label, ph = "") => `<label>${label} <input class="field-input" data-rj="${k}" value="${e(v[k])}" placeholder="${e(ph)}"></label>`;
  const date = (k, label) => `<label>${label} <input type="date" class="field-input" data-rj="${k}" value="${e(v[k])}"></label>`;
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-rj="${k}">${Object.entries(opts).map(([x, t]) => `<option value="${e(x)}"${String(v[k]) === x ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>`;
  const fed = v.route === "federal";
  const clock = [
    d.appealEnds && `Appeal time ends about <strong>${e(d.appealEnds)}</strong>`,
    d.canRegisterOn && !v.filedOn && `Can register from <strong>${e(d.canRegisterOn)}</strong>`,
    d.enforceFrom && `Enforcement can start <strong>${e(d.enforceFrom)}</strong>`
  ].filter(Boolean);
  wrap.innerHTML = `
    <p class="field-hint">To collect where the debtor's property is, a judgment from another court usually has to be registered there first (${e(R.rule(v))}).</p>
    <div class="rj-fields">
      <label class="rj-wide">Which kind ${`<select class="field-input" data-rj="route">${Object.entries(R.ROUTES).map(([x, t]) => `<option value="${x}"${v.route === x ? " selected" : ""}>${e(t)}</option>`).join("")}</select>`}</label>
      ${inp("fromCourt", "Court that entered it")}${inp("fromCase", "Its case number")}
      ${date("enteredOn", "Entered on")}${inp("amount", "Amount ($)", "e.g. 12500.00")}
      ${inp("into", "Court where you'll register it", fed ? "e.g. U.S. District Court, N.D. Ga." : "e.g. Superior Court of Fulton County")}
      ${fed ? date("orderedOn", "Court ordered registration on (if early)") : sel("intoLaw", "That court's state", { "": "Other state", GA: "Georgia" })}
      ${fed ? "" : `<label>Waiting days after filing <input type="number" min="0" class="field-input" data-rj="waitDays" value="${e(v.waitDays)}" placeholder="${R.waitDays({ ...v, waitDays: "" }) ?? "e.g. 20"}"></label>`}
      <label class="rj-check"><input type="checkbox" data-rj="appealPending"${v.appealPending ? " checked" : ""}> An appeal or motion is pending</label>
      ${inp("debtorName", "Debtor")}${inp("debtorAddress", "Debtor's last known address")}
      ${inp("creditorName", "You (judgment creditor)")}${inp("creditorAddress", "Your mailing address")}
      ${date("filedOn", "Filed on")}${fed ? "" : date("noticeOn", "Notice mailed on")}
      ${sel("outcome", "Status", R.OUTCOMES)}
    </div>
    ${clock.length ? `<ul class="rj-clocks">${clock.map(t => `<li>${t}</li>`).join("")}</ul>` : ""}
    <h4>Checklist</h4>
    <ul class="rj-checks">${R.checklist(caseData).map(c => `<li><label><input type="checkbox" data-rj-check="${c.id}"${c.done ? " checked" : ""}> <span><strong>${e(c.title)}</strong> <span class="field-hint">${e(c.text)}</span></span></label></li>`).join("")}</ul>
    <div class="rj-warn">${R.warnings(caseData).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="rj-actions">
      <button type="button" class="btn btn-primary" data-rj-draft>${fed ? "Draft the request" : "Draft the affidavit and notice"}</button>
      ${v.outcome === "registered" || v.checks.wait ? `<button type="button" class="btn" data-rj-collect>Open Collect a judgment</button>` : ""}
    </div>`;
};

window.openRegisterJudgment = async function openRegisterJudgment() {
  const wrap = document.createElement("div");
  wrap.className = "register-judgment";
  const draw = () => renderRegisterJudgment(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.rjCheck) RegisterJudgment.toggle(caseData, t.dataset.rjCheck, t.checked);
    else if (t.dataset.rj) RegisterJudgment.set(caseData, { [t.dataset.rj]: t.type === "checkbox" ? t.checked : t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-rj-draft")) { const r = draftRegisterJudgment(); notify(`Drafted: ${r.title}.`, "success"); }
    else if (btn.hasAttribute("data-rj-collect")) { wrap.closest("dialog")?.close(); openJudgmentCollection(); }
  });
  await openDialog({ title: "Register a judgment elsewhere", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
