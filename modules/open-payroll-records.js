// Function Module: Employee hours and pay records (#1100). Workers, daily hours, pay periods, what's flagged, and one
// worker's printable record. Logic in payroll-records.js.
window.prEsc = function prEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Puts one worker's hours and pay record into a draft for printing */
window.draftPayrollRecord = function draftPayrollRecord(workerId, opts = {}) {
  const w = PayrollRecords.read(caseData).workers.find(x => x.id === workerId); if (!w) return { error: `No worker ${workerId}.` };
  const title = `Hours and pay record: ${w.name}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${PayrollRecords.recordHtml(caseData, workerId, opts)}</div>`);
  saveCaseState();
  return { title };
};

window.addPayrollDocs = async function addPayrollDocs(files) {
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, PayrollRecords.TAG);
  saveCaseState(); renderAll();
  return added.length;
};

window.renderPayrollRecords = function renderPayrollRecords(wrap, pick) {
  const P = PayrollRecords, e = prEsc, t = P.read(caseData), A = P.analysis(caseData), w = t.workers.find(x => x.id === pick);
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  const docs = CaseDocs.exhibits(caseData).filter(ex => (ex.tags || []).includes(P.TAG));
  let editor = "";
  if (w) {
    const a = A[w.id], f = (k, l, type = "text") => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "num" ? 'inputmode="decimal"' : ""} class="field-input" data-prw="${k}" value="${e(k === "rate" ? (w.rate ? (w.rate / 100).toFixed(2) : "") : w[k] || "")}"></label>`;
    const time = t.time.filter(x => x.workerId === w.id).sort((x, y) => y.on.localeCompare(x.on)), per = t.periods.filter(x => x.workerId === w.id).sort((x, y) => y.from.localeCompare(x.from));
    editor = `<div class="pr-editor">
      <div class="pr-grid">${f("name", "Name")}${f("role", "Job")}<label>Paid by <select class="field-input" data-prw="payType">${opts(P.PAY, w.payType)}</select></label>${f("rate", w.payType === "hourly" ? "Hourly rate ($)" : "Rate ($)", "num")}${f("startOn", "Started", "date")}${f("endOn", "Ended", "date")}
        <label class="pr-check"><input type="checkbox" data-prw-flag="i9"${w.i9 ? " checked" : ""}> I-9 on file</label><label class="pr-check"><input type="checkbox" data-prw-flag="w4"${w.w4 ? " checked" : ""}> W-4 on file</label></div>
      <p class="pr-summary">${e(a.hours)} hours logged · ${e(P.money(a.gross))} gross paid${a.overWeeks.length ? ` · <strong>${a.overWeeks.length} week${a.overWeeks.length === 1 ? "" : "s"} over 40 hours</strong>` : ""}</p>
      <h4>Hours</h4>
      <ul class="pr-list">${time.slice(0, 30).map(x => `<li class="${a.unpaidDays.includes(x.on) ? "pr-flagged" : ""}"><span><strong>${e(x.on)}</strong> · ${e(x.hours)} h${x.notes ? ` · ${e(x.notes)}` : ""}</span><button type="button" class="btn btn-sm" data-pr-del="${e(x.id)}" aria-label="Remove ${e(x.on)} hours">Remove</button></li>`).join("") || `<li class="pr-empty">None yet.</li>`}${time.length > 30 ? `<li class="pr-empty">${time.length - 30} earlier days in the printed record.</li>` : ""}</ul>
      <div class="pr-add"><input type="date" class="field-input" id="prOn" aria-label="Day worked"><input class="field-input" id="prHours" inputmode="decimal" placeholder="Hours" aria-label="Hours worked"><input class="field-input" id="prNote" placeholder="Note" aria-label="Hours note"><button type="button" class="btn btn-sm" data-pr-act="time">Add hours</button></div>
      <h4>Pay periods</h4>
      <ul class="pr-list">${per.map(p => { const pa = a.periods.find(y => y.id === p.id); return `<li class="${pa.short ? "pr-flagged" : ""}"><span><strong>${e(p.from)} to ${e(p.to)}</strong> · ${e(pa.hours)} h · ${e(P.money(p.gross))} gross − ${e(P.money(p.deductions))} = ${e(P.money(pa.net))}${p.paidOn ? ` · paid ${e(p.paidOn)}` : ""}</span><label class="pr-check"><input type="checkbox" data-pr-stub="${e(p.id)}"${p.stub ? " checked" : ""}> Stub</label><button type="button" class="btn btn-sm" data-pr-del="${e(p.id)}" aria-label="Remove pay period ${e(p.from)}">Remove</button></li>`; }).join("") || `<li class="pr-empty">None yet.</li>`}</ul>
      <div class="pr-add"><input type="date" class="field-input" id="prFrom" aria-label="Period from"><input type="date" class="field-input" id="prTo" aria-label="Period to"><input class="field-input" id="prGross" inputmode="decimal" placeholder="Gross ($)" aria-label="Gross pay"><input class="field-input" id="prDed" inputmode="decimal" placeholder="Deductions ($)" aria-label="Deductions"><input type="date" class="field-input" id="prPaid" aria-label="Paid on"><button type="button" class="btn btn-sm" data-pr-act="period">Add pay period</button></div>
      <div class="pr-actions"><button type="button" class="btn btn-primary" data-pr-act="record">Print this worker's record</button><button type="button" class="btn btn-sm" data-pr-del="${e(w.id)}">Remove worker</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <p class="field-hint">Keeps the hours and pay you enter. Copy deductions from your payroll provider; this doesn't figure taxes or overtime.</p>
    <label class="pr-employer">Employer <input class="field-input" data-pr="employer" value="${e(t.employer)}"></label>
    <h4>Workers</h4>
    <ul class="pr-list">${t.workers.map(x => `<li class="${x.id === pick ? "pr-picked" : ""}${A[x.id].overWeeks.length || A[x.id].periods.some(p => p.short) ? " pr-flagged" : ""}"><button type="button" class="btn-link" data-pr-pick="${e(x.id)}">${e(x.name)}</button><span>${e(x.role || P.PAY[x.payType])}${x.endOn ? ` · ended ${e(x.endOn)}` : ""}</span></li>`).join("") || `<li class="pr-empty">None yet.</li>`}</ul>
    <div class="pr-add"><input class="field-input" id="prName" placeholder="Name" aria-label="Worker name"><input class="field-input" id="prRate" inputmode="decimal" placeholder="Hourly rate ($)" aria-label="Worker hourly rate"><button type="button" class="btn btn-sm" data-pr-act="worker">Add worker</button></div>
    ${editor}
    <div class="pr-docs"><span>${docs.length ? `<strong>Documents: ${docs.map(d => e(d.id)).join(", ")}</strong>` : "Add timesheets, pay stubs and payroll reports."}</span><label class="btn btn-sm">Add documents<input type="file" multiple hidden class="pr-files" aria-label="Payroll documents"></label></div>
    <div class="pr-warn">${P.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>`;
};

window.openPayrollRecords = async function openPayrollRecords() {
  const P = PayrollRecords, wrap = document.createElement("div");
  wrap.className = "payroll-records";
  let pick = P.read(caseData).workers[0]?.id || "";
  const draw = () => renderPayrollRecords(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".pr-files")) { const n = await addPayrollDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.prwFlag) done(P.updateWorker(caseData, pick, { [x.dataset.prwFlag]: x.checked }));
    else if (x.dataset.prStub) done(P.updatePeriod(caseData, x.dataset.prStub, { stub: x.checked }));
    else if (x.dataset.prw) done(P.updateWorker(caseData, pick, { [x.dataset.prw]: x.value }));
    else if (x.dataset.pr) done(P.set(caseData, { [x.dataset.pr]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value, act = b.dataset.prAct;
    if (act === "worker") { const r = P.addWorker(caseData, { name: v("prName"), rate: v("prRate") }); if (r.worker) pick = r.worker.id; done(r); }
    else if (act === "time") done(P.addTime(caseData, pick, { on: v("prOn"), hours: v("prHours"), notes: v("prNote") }));
    else if (act === "period") done(P.addPeriod(caseData, pick, { from: v("prFrom"), to: v("prTo"), gross: v("prGross"), deductions: v("prDed"), paidOn: v("prPaid") }));
    else if (act === "record") { const r = draftPayrollRecord(pick); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.prPick) { pick = b.dataset.prPick; draw(); }
    else if (b.dataset.prDel) { if (done(P.remove(caseData, b.dataset.prDel)) && b.dataset.prDel === pick) { pick = P.read(caseData).workers[0]?.id || ""; draw(); } }
  });
  await openDialog({ title: "Hours and pay records", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
