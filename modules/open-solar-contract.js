// Function Module: Solar panel or home energy contract problems (#992). The contract, problems, monthly bills, the
// demand, documents (exhibits) and drafts. Logic in solar-contract.js.
window.slrEsc = function slrEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a cancellation ("cancel"), a demand to fix or unwind ("demand") or a lender dispute ("lender") */
window.draftSolarContractDoc = function draftSolarContractDoc(which = "demand") {
  const S = SolarContract, t = S.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.company || "solar company";
  const [title, html] = which === "cancel" ? [`Notice of cancellation: ${who}`, S.cancelHtml(caseData, { name })]
    : which === "demand" ? [`Demand to fix or cancel: ${who}`, S.demandHtml(caseData, { name })]
    : which === "lender" ? [`Dispute to lender: ${t.lender || "lender"}`, S.lenderHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is cancel, demand or lender." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the contract, loan papers, sales materials, utility bills and monitoring screenshots as exhibits tagged solar-contract */
window.addSolarContractDocs = async function addSolarContractDocs(files) {
  const S = SolarContract;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const company = S.read(caseData).company;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, S.TAG); ex.solarContract = { company, at: new Date().toISOString() }; }
  S.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderSolarContract = function renderSolarContract(wrap) {
  const S = SolarContract, e = slrEsc, t = S.read(caseData), A = S.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-slr="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-slr="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-slr="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-slr="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  const cell = (x, k, l, money = true) => `<input class="field-input" inputmode="decimal" data-slr-bill="${e(x.id)}" data-k="${k}" value="${money ? $(x[k]) : (x[k] || "")}" aria-label="${e(l)} ${e(x.month)}">`;
  wrap.innerHTML = `
    <h4 class="slr-first">The contract</h4>
    <div class="slr-grid">${txt("company", "Company")}${sel("deal", "Deal", S.DEALS)}${txt("lender", "Lender or leasing company")}${sel("salesHow", "Where you signed", S.SALES)}${d("signedOn", "Signed on")}${d("cancelledOn", "Cancelled on")}
      ${amt("price", "Price ($)")}${amt("monthly", "Monthly payment ($)")}${amt("promisedSavings", "Promised monthly savings ($)")}${d("installedOn", "Installed on")}${d("ptoOn", "Turned on (PTO)")}</div>
    ${A.cancelBy ? `<p class="slr-total">Cancel by midnight <strong>${e(A.cancelBy)}</strong></p>` : ""}
    <h4>What went wrong</h4>
    <div class="slr-checks">${Object.entries(S.PROBLEMS).map(([k, l]) => `<label class="slr-check"><input type="checkbox" data-slr-problem="${k}"${t.problems[k] ? " checked" : ""}> ${e(l)}</label>`).join("")}</div>
    <h4>Monthly bills and production</h4>
    ${t.bills.length ? `<table class="slr-bills"><thead><tr><th>Month</th><th>Utility bill ($)</th><th>Solar payment ($)</th><th>Made (kWh)</th><th>Promised (kWh)</th><th></th></tr></thead><tbody>${t.bills.map(x => `<tr><td>${e(x.month)}</td><td>${cell(x, "utility", "Utility bill")}</td><td>${cell(x, "payment", "Solar payment")}</td><td>${cell(x, "produced", "Made", false)}</td><td>${cell(x, "promised", "Promised", false)}</td><td><button type="button" class="btn btn-sm" data-slr-del="${e(x.id)}" aria-label="Remove ${e(x.month)}">Remove</button></td></tr>`).join("")}</tbody></table>` : `<p class="slr-note">Add a row per month from your utility bills and the system's monitoring app.</p>`}
    <div class="slr-add"><input type="month" class="field-input" id="slrMonth" aria-label="Bill month"><button type="button" class="btn btn-sm" data-slr-act="bill">Add month</button></div>
    ${A.months ? `<p class="slr-total">Average monthly cost <strong>${e(S.money(A.avgCost))}</strong> (utility plus solar)${A.productionPct != null ? `; made <strong>${A.productionPct}%</strong> of the promised power` : ""}</p>` : ""}
    <h4>Your demand</h4>
    <div class="slr-grid">${d("demandSentOn", "Demand sent")}<label>Days for their answer <input class="field-input" inputmode="numeric" data-slr="responseDays" value="${t.responseDays}"></label>${d("answerOn", "Answered on")}</div>
    <div class="slr-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the contract, loan or lease, sales materials, utility bills and monitoring screenshots."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="slr-files" aria-label="Solar contract documents"></label></div>
    <div class="slr-actions">${A.cancelBy ? `<button type="button" class="btn btn-primary" data-slr-doc="cancel">Draft: cancel</button>` : ""}<button type="button" class="btn${A.cancelBy ? "" : " btn-primary"}" data-slr-doc="demand">Draft: demand to fix or cancel</button>${t.deal !== "cash" ? `<button type="button" class="btn" data-slr-doc="lender">Draft: dispute with the lender</button>` : ""}</div>
    <div class="slr-links"><button type="button" class="btn-link" data-slr-open="cooling">Cooling-off cancellation</button><button type="button" class="btn-link" data-slr-open="lien">Lien on my home</button><button type="button" class="btn-link" data-slr-open="contractor">Contractor dispute</button><button type="button" class="btn-link" data-slr-open="deadlines">Deadlines</button></div>
    <div class="slr-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openSolarContract = async function openSolarContract() {
  const S = SolarContract, wrap = document.createElement("div");
  wrap.className = "solar-contract";
  const draw = () => renderSolarContract(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".slr-files")) { const n = await addSolarContractDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.slrProblem) done(S.set(caseData, { problems: { [x.dataset.slrProblem]: x.checked } }));
    else if (x.dataset.slrBill) done(S.updateBill(caseData, x.dataset.slrBill, { [x.dataset.k]: x.value }));
    else if (x.dataset.slr) done(S.set(caseData, { [x.dataset.slr]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.slrAct === "bill") done(S.addBill(caseData, { month: wrap.querySelector("#slrMonth").value }));
    else if (b.dataset.slrDel) done(S.removeBill(caseData, b.dataset.slrDel));
    else if (b.dataset.slrDoc) { const r = draftSolarContractDoc(b.dataset.slrDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.slrOpen) { wrap.closest("dialog")?.close(); ({ cooling: () => openCoolingOff?.(), lien: () => openHomeLien?.(), contractor: () => openContractorDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.slrOpen]?.(); }
  });
  await openDialog({ title: "Solar or home energy contract", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
