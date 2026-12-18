// Function Module: Retirement plan benefits claim (#1034). The plan, pay periods with deposits, the claim, decision
// and appeal, documents (exhibits) and drafts. Logic in retirement-plan.js.
window.rplEsc = function rplEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a plan documents request ("documents"), a benefit claim ("claim") or an appeal ("appeal") */
window.draftRetirementPlanDoc = function draftRetirementPlanDoc(which = "documents") {
  const R = RetirementPlan, name = getDocumentContext?.().activeParty?.name || "";
  const map = { documents: ["Request for plan documents", R.docsHtml], claim: ["Retirement plan benefit claim", R.claimHtml], appeal: ["Retirement plan appeal", R.appealHtml] };
  if (!map[which]) return { error: "Document is documents, claim or appeal." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files pay stubs, plan statements, the summary plan description and letters as exhibits tagged retirement-plan */
window.addRetirementPlanDocs = async function addRetirementPlanDocs(files) {
  const R = RetirementPlan;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, R.TAG); ex.retirementPlan = { at: new Date().toISOString() }; }
  R.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderRetirementPlan = function renderRetirementPlan(wrap) {
  const R = RetirementPlan, e = rplEsc, t = R.read(caseData), A = R.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const cash = c => (c ? (c / 100).toFixed(2) : "");
  const f = (k, l, type = "text") => `<label class="rpl-mini">${l}<input${type === "date" ? ' type="date"' : ""} class="field-input" data-rpl-field="${k}" value="${e(t[k] || "")}"></label>`;
  const c = (k, l) => `<label class="rpl-check"><input type="checkbox" data-rpl-field="${k}"${t[k] ? " checked" : ""}> ${l}</label>`;
  const pf = (x, k, l) => `<label class="rpl-mini">${l}<input inputmode="decimal" class="field-input" data-rpl-id="${e(x.id)}" data-rpl-field="${k}" value="${e(cash(x[k]))}"></label>`;
  wrap.innerHTML = `
    <div class="rpl-fields">${f("employer", "Employer")}${f("plan", "Plan name")}<label class="rpl-mini">Kind<select class="field-input" data-rpl-field="kind">${opts(R.KINDS, t.kind)}</select></label>${f("administrator", "Plan administrator")}
      ${f("requestedOn", "Asked for plan documents on", "date")}${c("received", "Got them")}</div>
    ${A.missing || A.matchMissing ? `<p class="rpl-total">Not deposited: <strong>${e(R.money(A.missing))}</strong> from pay${A.matchMissing ? `, <strong>${e(R.money(A.matchMissing))}</strong> match` : ""}</p>` : ""}
    <h4>Pay periods</h4>
    <ul class="rpl-list">${t.periods.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><div class="rpl-row"><span><strong>${e(x.id)}</strong> ${e(x.period)}${r.missing ? ` <em class="rpl-near">${e(R.money(r.missing))} not deposited</em>` : ""}${r.matchMissing ? ` <em class="rpl-near">match short ${e(R.money(r.matchMissing))}</em>` : ""}</span>
        <button type="button" class="btn btn-sm" data-rpl-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="rpl-fields">${pf(x, "withheld", "Withheld $")}${pf(x, "deposited", "Deposited $")}${pf(x, "match", "Match owed $")}${pf(x, "matchPaid", "Match deposited $")}</div></li>`; }).join("") || `<li class="rpl-empty">None yet. Compare pay stubs with plan statements.</li>`}</ul>
    <div class="rpl-add"><label class="rpl-mini">Month<input type="month" class="field-input" id="rplPeriod"></label><input class="field-input rpl-short" id="rplWithheld" inputmode="decimal" placeholder="Withheld $" aria-label="Withheld">
      <input class="field-input rpl-short" id="rplDeposited" inputmode="decimal" placeholder="Deposited $" aria-label="Deposited"><button type="button" class="btn btn-sm" data-rpl-act="period">Add</button></div>
    <h4>Claim and appeal</h4>
    <div class="rpl-fields">${f("claimOn", "Claim sent on", "date")}${f("claimFor", "What the claim is for")}<label class="rpl-mini">Decision<select class="field-input" data-rpl-field="decision">${opts(R.DECISIONS, t.decision)}</select></label>
      ${f("decidedOn", "Decided on", "date")}${c("citesTerms", "Decision cites plan terms")}<label class="rpl-mini">Days to appeal (letter)<input inputmode="numeric" class="field-input" data-rpl-field="appealDays" value="${e(t.appealDays || "")}" placeholder="${A.appealDays}"></label>${f("appealOn", "Appealed on", "date")}</div>
    ${A.appealBy ? `<p class="rpl-total">Appeal by <strong>${e(A.appealBy)}</strong>${A.appealNear ? ` <em class="rpl-near">soon</em>` : ""}${A.appealMissed ? ` <em class="rpl-near">passed</em>` : ""}</p>` : ""}
    <div class="rpl-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add pay stubs, plan statements, the summary plan description and letters from the plan."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="rpl-files" aria-label="Retirement plan documents"></label></div>
    <div class="rpl-actions"><button type="button" class="btn btn-primary" data-rpl-doc="documents">Draft: plan documents request</button><button type="button" class="btn" data-rpl-doc="claim">Draft: benefit claim</button><button type="button" class="btn" data-rpl-doc="appeal">Draft: appeal</button></div>
    <div class="rpl-links"><button type="button" class="btn-link" data-rpl-open="wages">Unpaid wages</button><button type="button" class="btn-link" data-rpl-open="deadlines">Deadlines</button></div>
    <div class="rpl-warn">${R.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openRetirementPlan = async function openRetirementPlan() {
  const R = RetirementPlan, wrap = document.createElement("div");
  wrap.className = "retirement-plan";
  const draw = () => renderRetirementPlan(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target, val = x.type === "checkbox" ? x.checked : x.value;
    if (x.matches(".rpl-files")) { const n = await addRetirementPlanDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.rplId) done(R.updatePeriod(caseData, x.dataset.rplId, { [x.dataset.rplField]: val }));
    else if (x.dataset.rplField) done(R.set(caseData, { [x.dataset.rplField]: val }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.rplAct) {
      const r = R.addPeriod(caseData, { period: v("rplPeriod"), withheld: v("rplWithheld"), deposited: v("rplDeposited") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.rplDel) done(R.removePeriod(caseData, b.dataset.rplDel));
    else if (b.dataset.rplDoc) { const r = draftRetirementPlanDoc(b.dataset.rplDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.rplOpen) { wrap.closest("dialog")?.close(); ({ wages: () => openWageClaim?.(), deadlines: () => openDeadlines?.() })[b.dataset.rplOpen]?.(); }
  });
  await openDialog({ title: "Retirement plan claim", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
