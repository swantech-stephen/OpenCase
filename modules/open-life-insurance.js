// Function Module: Life insurance claim (#962). The policy, the claim, each letter and document (exhibits), the
// appeal date and drafts. Logic in life-insurance.js.
window.lfiEsc = function lfiEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a request for the claim file ("file"), an appeal ("appeal") or a state insurance department complaint ("complaint") */
window.draftLifeInsuranceDoc = function draftLifeInsuranceDoc(which = "file") {
  const L = LifeInsurance, t = L.read(caseData), name = t.claimant || getDocumentContext?.().activeParty?.name || "", who = t.insured || t.insurer || "life insurance";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "file" ? [`Request for claim file and policy: ${who}`, L.fileRequestHtml(caseData, { name })]
    : which === "appeal" ? [`Appeal of life insurance denial: ${who}`, L.appealHtml(caseData, { name, label })]
    : which === "complaint" ? [`Insurance department complaint: ${t.insurer || who}`, L.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is file, appeal or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the policy, death certificate, letters from the insurer etc. as exhibits tagged life-insurance */
window.addLifeInsuranceDocs = async function addLifeInsuranceDocs(files) {
  const L = LifeInsurance;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const t = L.read(caseData);
  for (const ex of added) { CaseDocs.addTag(caseData, ex, L.TAG); ex.lifeInsurance = { policyNo: t.policyNo, at: new Date().toISOString() }; }
  L.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderLifeInsurance = function renderLifeInsurance(wrap) {
  const L = LifeInsurance, e = lfiEsc, t = L.read(caseData), A = L.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-lfi="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-lfi="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-lfi="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, opts) => `<label>${l} <select class="field-input" data-lfi="${k}">${opts}</select></label>`;
  wrap.innerHTML = `
    <h4 class="lfi-first">The policy</h4>
    <div class="lfi-grid">${txt("insurer", "Insurance company")}${txt("policyNo", "Policy number")}${txt("insured", "Person who died")}${txt("claimant", "You (beneficiary)")}
      ${d("issuedOn", "Policy issued")}${d("deathOn", "Date of death")}${amt("faceAmount", "Benefit amount ($)")}${txt("state", "State", "OH")}
      <label class="lfi-check"><input type="checkbox" data-lfi="throughWork"${t.throughWork ? " checked" : ""}> Coverage through work (ERISA)</label></div>
    ${A.contestable ? `<p class="lfi-flag">Death came within ${L.CONTESTABLE_YEARS} years of issue (until ${e(A.contestableUntil)}): the insurer may review the application.</p>` : ""}
    <h4>The claim</h4>
    <div class="lfi-grid">${d("claimFiledOn", "Claim filed")}${sel("status", "Status", Object.entries(L.STATUS).map(([k, v]) => `<option value="${k}"${k === t.status ? " selected" : ""}>${e(v)}</option>`).join(""))}
      ${sel("reason", "Reason given", `<option value="">(none)</option>` + Object.entries(L.REASONS).map(([k, r]) => `<option value="${k}"${k === t.reason ? " selected" : ""}>${e(r.label)}</option>`).join(""))}
      ${d("decisionOn", "Decision letter dated")}${d("appealBy", "Appeal by (from the letter)")}${d("fileRequestedOn", "Claim file asked for")}${d("appealedOn", "Appeal sent")}${d("paidOn", "Paid on")}${amt("paidAmount", "Amount paid ($)")}
      <label class="lfi-wide">Others claiming the money <input class="field-input" data-lfi="otherClaimants" value="${e(t.otherClaimants)}" placeholder="Ex-spouse says she is still the beneficiary"></label></div>
    <div class="lfi-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the policy, death certificate, claim form and every letter from the insurer."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="lfi-files" aria-label="Life insurance documents"></label></div>
    ${A.appealDue || A.waiting ? `<div class="lfi-info">${A.appealDue ? `<p>Appeal by <strong>${e(A.appealDue)}</strong>${A.appealGuessed ? " (60 days; use the letter's date if later)" : ""}${t.appealedOn ? ` · sent ${e(t.appealedOn)}` : ""}</p>` : ""}${A.waiting ? `<p>Waiting <strong>${A.waiting} days</strong> since the claim was filed</p>` : ""}${A.short ? `<p>Paid <strong>${e(L.money(A.short))}</strong> less than the benefit</p>` : ""}</div>` : ""}
    <div class="lfi-actions"><button type="button" class="btn btn-primary" data-lfi-doc="file">Draft: ask for the claim file and policy</button><button type="button" class="btn" data-lfi-doc="appeal">Draft: appeal</button><button type="button" class="btn" data-lfi-doc="complaint">Draft: insurance department complaint</button></div>
    <div class="lfi-links"><button type="button" class="btn-link" data-lfi-open="estate">Small estate</button><button type="button" class="btn-link" data-lfi-open="funeral">Funeral home</button><button type="button" class="btn-link" data-lfi-open="insurance">Other insurance claims</button><button type="button" class="btn-link" data-lfi-open="deadlines">Deadlines</button></div>
    <div class="lfi-warn">${L.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openLifeInsurance = async function openLifeInsurance() {
  const L = LifeInsurance, wrap = document.createElement("div");
  wrap.className = "life-insurance";
  const draw = () => renderLifeInsurance(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".lfi-files")) { const n = await addLifeInsuranceDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.lfi) done(L.set(caseData, { [x.dataset.lfi]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.lfiDoc) { const r = draftLifeInsuranceDoc(b.dataset.lfiDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.lfiOpen) { wrap.closest("dialog")?.close(); ({ estate: () => openSmallEstate?.(), funeral: () => openFuneralHome?.(), insurance: () => openInsuranceClaim?.(), deadlines: () => openDeadlines?.() })[b.dataset.lfiOpen]?.(); }
  });
  await openDialog({ title: "Life insurance claim", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
