// Function Module: Remove PMI on a mortgage (#1009). The loan, today's balance, payment history, the schedule dates,
// documents (exhibits) and drafts. Logic in pmi-removal.js.
window.pmrEsc = function pmrEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the cancellation request ("request"), a follow-up ("followup") or a CFPB complaint ("cfpb") */
window.draftPmiRemovalDoc = function draftPmiRemovalDoc(which = "request") {
  const P = PmiRemoval, t = P.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.servicer || "servicer";
  const [title, html] = which === "request" ? [`PMI cancellation request: ${who}`, P.requestHtml(caseData, { name })]
    : which === "followup" ? [`PMI follow-up: ${who}`, P.followupHtml(caseData, { name })]
    : which === "cfpb" ? [`CFPB complaint: ${who} PMI`, P.cfpbHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is request, followup or cfpb." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the closing disclosure, mortgage statements, the PMI disclosure and any appraisal as exhibits tagged pmi-removal */
window.addPmiRemovalDocs = async function addPmiRemovalDocs(files) {
  const P = PmiRemoval;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const servicer = P.read(caseData).servicer;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, P.TAG); ex.pmiRemoval = { servicer, at: new Date().toISOString() }; }
  P.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderPmiRemoval = function renderPmiRemoval(wrap) {
  const P = PmiRemoval, e = pmrEsc, t = P.read(caseData), A = P.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-pmr="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const cash = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-pmr="${k}" value="${t[k] ? (t[k] / 100).toFixed(2) : ""}"></label>`;
  const num = (k, l, v) => `<label>${l} <input class="field-input" inputmode="decimal" data-pmr="${k}" value="${e(v)}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-pmr="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const pct = x => `${(x * 100).toFixed(1)}%`;
  wrap.innerHTML = `
    <h4 class="pmr-first">The loan</h4>
    <div class="pmr-grid">${txt("servicer", "Servicer")}${txt("loan", "Loan number")}<label>Loan type <select class="field-input" data-pmr="loanType">${opts(P.TYPES, t.loanType)}</select></label>${d("closedOn", "Closed on")}
      ${cash("originalValue", "Original value ($)")}${cash("originalBalance", "Original loan ($)")}${num("rate", "Rate (%)", t.rate || "")}${num("termMonths", "Term (months)", t.termMonths)}</div>
    <h4>Now</h4>
    <div class="pmr-grid">${cash("currentBalance", "Balance ($)")}${d("balanceOn", "As of")}${cash("pmiMonthly", "PMI per month ($)")}${num("late30", "Late 30+ days (past 12 mo.)", t.late30)}${num("late60", "Late 60+ days (past 24 mo.)", t.late60)}
      ${cash("appraisedValue", "New appraisal ($)")}${d("appraisedOn", "Appraised on")}${d("requestedOn", "Asked to cancel on")}${d("endedOn", "PMI stopped on")}</div>
    ${A.ready ? `<div class="pmr-dates"><p>Payment (principal and interest): <strong>${e(P.money(A.pay))}</strong>${A.ltv ? `; balance is <strong>${pct(A.ltv)}</strong> of the original value${A.appraisedLtv ? `, ${pct(A.appraisedLtv)} of the new appraisal` : ""}` : ""}</p>
      <ul class="pmr-list"><li>80% by schedule (you can ask): <strong>${e(A.requestOn)}</strong>${A.canRequest ? ` <em class="pmr-near">you can ask now</em>` : ""}</li><li>78% by schedule (ends automatically): <strong>${e(A.autoOn)}</strong></li><li>Loan midpoint (must end): <strong>${e(A.midOn)}</strong></li>${A.overpaid ? `<li>Paid after it should have ended: <strong>${e(P.money(A.overpaid))}</strong> (${A.overMonths} months)</li>` : ""}</ul></div>` : ""}
    <div class="pmr-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the closing disclosure, the PMI disclosure from closing, recent statements and any appraisal."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="pmr-files" aria-label="Mortgage insurance documents"></label></div>
    <div class="pmr-actions"><button type="button" class="btn${t.requestedOn ? "" : " btn-primary"}" data-pmr-doc="request">Draft: cancellation request</button><button type="button" class="btn${t.requestedOn || A.overpaid ? " btn-primary" : ""}" data-pmr-doc="followup">Draft: follow-up</button><button type="button" class="btn" data-pmr-doc="cfpb">Draft: CFPB complaint</button></div>
    <div class="pmr-links"><button type="button" class="btn-link" data-pmr-open="servicer">Mortgage servicer problem</button><button type="button" class="btn-link" data-pmr-open="deadlines">Deadlines</button></div>
    <div class="pmr-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPmiRemoval = async function openPmiRemoval() {
  const P = PmiRemoval, wrap = document.createElement("div");
  wrap.className = "pmi-removal";
  const draw = () => renderPmiRemoval(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".pmr-files")) { const n = await addPmiRemovalDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.pmr) done(P.set(caseData, { [x.dataset.pmr]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.pmrDoc) { const r = draftPmiRemovalDoc(b.dataset.pmrDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.pmrOpen) { wrap.closest("dialog")?.close(); ({ servicer: () => openMortgageServicer?.(), deadlines: () => openDeadlines?.() })[b.dataset.pmrOpen]?.(); }
  });
  await openDialog({ title: "Remove PMI on a mortgage", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
