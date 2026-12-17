// Function Module: Workers' comp claim (#822). The injury, notice, claim, doctor visits and checks, the deadlines, and
// drafts of the written notice, a claim file request and a hearing request outline. Logic in workers-comp.js.
window.wcEsc = function wcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the notice of injury ("notice"), a claim file request ("file") or the hearing outline ("hearing") */
window.draftWorkersCompDoc = function draftWorkersCompDoc(which = "notice") {
  const W = WorkersComp, t = W.read(caseData);
  if (!t.injuredOn) return { error: "Enter the date of the injury first." };
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "notice" ? ["letter", "Written notice of work injury", W.noticeHtml(caseData, { name })]
    : which === "file" ? ["letter", "Request for workers' comp claim file", W.fileRequestHtml(caseData, { name })]
    : which === "hearing" ? ["brief", "Outline: workers' comp hearing request", W.hearingOutlineHtml(caseData)] : [];
  if (!title) return { error: "Document is notice, file or hearing." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderWorkersComp = function renderWorkersComp(wrap) {
  const W = WorkersComp, e = wcEsc, t = W.read(caseData), d = W.dates(caseData), tt = W.totals(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-wc="${k}" value="${e(t[k])}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Reporting the injury to your employer and filing a claim with the state are two different steps. Keep copies of everything.</p>
    <div class="wc-grid">
      <label>State <select class="field-input" data-wc="state"><option value="">Choose…</option>${Object.entries(W.STATES).map(([k, s]) => `<option value="${k}"${t.state === k ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      ${inp("injuredOn", "Injury date", "date")}${inp("how", "What happened")}${inp("bodyParts", "Body parts hurt")}${inp("employer", "Employer")}${inp("insurer", "Insurer or adjuster")}${inp("claimNumber", "Claim number")}
      <label>Weekly wage <input class="field-input" data-wc="weeklyWage" value="${t.weeklyWage ? (t.weeklyWage / 100).toFixed(2) : ""}" inputmode="decimal"></label>
      ${inp("reportedOn", "Told employer on", "date")}${inp("reportedTo", "Told whom")}
      <label>How <select class="field-input" data-wc="reportedHow"><option value="">—</option><option value="written"${t.reportedHow === "written" ? " selected" : ""}>In writing</option><option value="verbal"${t.reportedHow === "verbal" ? " selected" : ""}>Verbally</option></select></label>
      ${inp("claimFiledOn", "Claim filed", "date")}${inp("deniedOn", "Denied", "date")}${inp("backToWorkOn", "Back to work", "date")}</div>
    ${d.noticeBy ? `<p class="wc-total">Notice to employer by <strong>${e(d.noticeBy)}</strong>${d.claimBy ? ` · claim by <strong>${e(d.claimBy)}</strong>` : ""}${d.decisionBy ? ` · employer decides by <strong>${e(d.decisionBy)}</strong>` : ""}${tt.paid ? ` · paid so far ${e(W.money(tt.paid))}` : ""}</p>` : ""}
    <h3 class="wc-h">Doctor visits</h3>
    <ul class="wc-list">${t.visits.map(v => `<li class="wc-item wc-line"><span><strong>${e(v.on)}</strong> <span class="wc-meta">${e(v.provider)}${v.authorized ? "" : " · not authorized"}${v.restrictions ? ` · ${e(v.restrictions)}` : ""}${v.nextOn ? ` · next ${e(v.nextOn)}` : ""}</span></span><button type="button" class="btn btn-small" data-wc-del="visits:${e(v.id)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="wc-add" data-wc-add="visit"><input type="date" class="field-input" name="on" title="Visit date"><input class="field-input" name="provider" placeholder="Doctor or clinic"><input class="field-input" name="restrictions" placeholder="Work restrictions">
      <input type="date" class="field-input" name="nextOn" title="Next appointment"><label class="wc-check"><input type="checkbox" name="authorized" checked> Authorized</label><button type="button" class="btn" data-wc-go="visit">Add</button></div>
    <h3 class="wc-h">Checks received</h3>
    <ul class="wc-list">${t.checks.map(k => `<li class="wc-item wc-line"><span>${e(k.on)} <span class="wc-meta">${e(W.money(k.amount))}</span></span><button type="button" class="btn btn-small" data-wc-del="checks:${e(k.id)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="wc-add" data-wc-add="check"><input type="date" class="field-input" name="on" title="Check date"><input class="field-input" name="amount" placeholder="Amount" inputmode="decimal"><button type="button" class="btn" data-wc-go="check">Add</button></div>
    <div class="wc-actions">
      <button type="button" class="btn btn-primary" data-wc-doc="notice">Draft: written notice to employer</button>
      <button type="button" class="btn" data-wc-doc="file">Draft: ask for the claim file</button>
      <button type="button" class="btn" data-wc-doc="hearing">Draft: hearing request outline</button>
    </div>
    <div class="wc-warn">${W.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Deadlines and benefits vary by state and by injury; check with the state agency. Information, not legal advice.</p>`;
};

window.openWorkersComp = async function openWorkersComp() {
  const W = WorkersComp, wrap = document.createElement("div");
  wrap.className = "workers-comp";
  const draw = () => renderWorkersComp(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.wc) done(W.set(caseData, { [x.dataset.wc]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.wcDoc) { const r = draftWorkersCompDoc(b.dataset.wcDoc); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.wcDel) { const [list, id] = b.dataset.wcDel.split(":"); W.remove(caseData, list, id); return done(); }
    if (b.dataset.wcGo) {
      const row = wrap.querySelector(`[data-wc-add="${b.dataset.wcGo}"]`), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      done(b.dataset.wcGo === "visit" ? W.addVisit(caseData, { on: v("on"), provider: v("provider"), restrictions: v("restrictions"), nextOn: v("nextOn"), authorized: row.querySelector('[name="authorized"]').checked })
        : W.addCheck(caseData, { on: v("on"), amount: v("amount") }));
    }
  });
  await openDialog({ title: "Workers' comp claim", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
