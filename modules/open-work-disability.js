// Function Module: Disability benefits through work (#1000). The plan, the denial, evidence for the appeal, dates,
// documents (exhibits) and drafts. Logic in work-disability.js.
window.wdcEsc = function wdcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a claim file request ("file"), the appeal ("appeal") or a request for more time ("extension") */
window.draftWorkDisabilityDoc = function draftWorkDisabilityDoc(which = "file") {
  const W = WorkDisability, t = W.read(caseData), name = getDocumentContext?.().activeParty?.name || "", plan = t.plan || "disability plan";
  const [title, html] = which === "file" ? [`Claim file request: ${plan}`, W.fileHtml(caseData, { name })]
    : which === "appeal" ? [`Disability appeal: ${plan}`, W.appealHtml(caseData, { name })]
    : which === "extension" ? [`Request for more time to appeal: ${plan}`, W.extensionHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is file, appeal or extension." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the denial letter, policy, claim file and medical records as exhibits tagged work-disability */
window.addWorkDisabilityDocs = async function addWorkDisabilityDocs(files) {
  const W = WorkDisability;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const plan = W.read(caseData).plan;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, W.TAG); ex.workDisability = { plan, at: new Date().toISOString() }; }
  W.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderWorkDisability = function renderWorkDisability(wrap) {
  const W = WorkDisability, e = wdcEsc, t = W.read(caseData), A = W.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-wdc="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-wdc="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map, blank) => `<label>${l} <select class="field-input" data-wdc="${k}">${blank ? `<option value="">${e(blank)}</option>` : ""}${Object.entries(map).filter(([v]) => v).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  const stageText = { claim: "No denial yet", denied: `Denied: appeal by <strong>${e(A.appealDue)}</strong>`, appealed: `Appealed: decision due about <strong>${e(A.decisionDue)}</strong>`, approved: "Approved on appeal", final: "Appeal denied" }[A.stage];
  wrap.innerHTML = `
    <h4 class="wdc-first">The plan and claim</h4>
    <div class="wdc-grid">${txt("plan", "Plan or policy", "Acme Long Term Disability Plan")}${txt("administrator", "Insurer or administrator")}${txt("employer", "Employer")}${txt("claimNo", "Claim number")}${sel("kind", "Coverage", W.KINDS)}
      ${d("lastWorked", "Last day worked")}<label>Monthly benefit ($) <input class="field-input" inputmode="decimal" data-wdc="monthly" value="${t.monthly ? (t.monthly / 100).toFixed(2) : ""}"></label>${sel("ssdi", "Social Security disability", W.SSDI)}</div>
    <h4>The denial and appeal</h4>
    <div class="wdc-grid">${d("denialOn", "Denial letter dated")}${sel("reason", "Reason given", W.REASONS, "Choose")}${d("appealBy", "Appeal by (if the letter says)")}${d("fileAskedOn", "Claim file asked for")}${d("fileReceivedOn", "Claim file received")}${d("appealedOn", "Appeal sent")}
      ${t.appealedOn ? `<label class="wdc-check"><input type="checkbox" data-wdc="extended"${t.extended ? " checked" : ""}> Plan took a 45-day extension</label>${d("decisionOn", "Decision dated")}${sel("result", "Result", W.RESULTS, "Waiting")}` : ""}${A.stage === "final" ? d("suitBy", "Deadline to sue (policy)") : ""}</div>
    <p class="wdc-total">${stageText}</p>
    <h4>Evidence for the appeal</h4>
    <ul class="wdc-list">${t.evidence.map(x => `<li><span><strong>${e(x.id)}</strong> ${e(x.what)}${x.source ? `, ${e(x.source)}` : ""}${x.dated ? `, ${e(x.dated)}` : ""}${x.sentOn ? ` <em class="wdc-sent">sent ${e(x.sentOn)}</em>` : ` <em class="wdc-near">not sent</em>`}</span><span class="wdc-row-actions">${x.sentOn ? "" : `<button type="button" class="btn btn-sm" data-wdc-sent="${e(x.id)}">Sent today</button>`}<button type="button" class="btn btn-sm" data-wdc-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></li>`).join("") || `<li class="wdc-empty">None yet. Doctors' letters answering the denial reason, function tests, records, statements from family or coworkers.</li>`}</ul>
    <div class="wdc-add"><input class="field-input" id="wdcWhat" placeholder="Letter on work limits" aria-label="Evidence"><input class="field-input wdc-src" id="wdcSource" placeholder="Dr. Lin, neurologist" aria-label="From"><input type="date" class="field-input wdc-date" id="wdcDated" aria-label="Dated"><button type="button" class="btn btn-sm" data-wdc-act="evidence">Add</button></div>
    <div class="wdc-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the denial letter, the policy or plan summary, the claim file, and medical records."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="wdc-files" aria-label="Disability plan documents"></label></div>
    <div class="wdc-actions"><button type="button" class="btn${t.fileAskedOn ? "" : " btn-primary"}" data-wdc-doc="file">Draft: ask for the claim file</button><button type="button" class="btn${t.fileAskedOn ? " btn-primary" : ""}" data-wdc-doc="appeal">Draft: the appeal</button><button type="button" class="btn" data-wdc-doc="extension">Draft: ask for more time</button></div>
    <div class="wdc-links"><button type="button" class="btn-link" data-wdc-open="ssa">Social Security disability appeal</button><button type="button" class="btn-link" data-wdc-open="health">Health insurance denial</button><button type="button" class="btn-link" data-wdc-open="deadlines">Deadlines</button></div>
    <div class="wdc-warn">${W.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openWorkDisability = async function openWorkDisability() {
  const W = WorkDisability, wrap = document.createElement("div");
  wrap.className = "work-disability";
  const draw = () => renderWorkDisability(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".wdc-files")) { const n = await addWorkDisabilityDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.wdc) done(W.set(caseData, { [x.dataset.wdc]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.wdcAct === "evidence") done(W.addEvidence(caseData, { what: wrap.querySelector("#wdcWhat").value, source: wrap.querySelector("#wdcSource").value, dated: wrap.querySelector("#wdcDated").value }));
    else if (b.dataset.wdcSent) done(W.markSent(caseData, b.dataset.wdcSent, new Date().toISOString().slice(0, 10)));
    else if (b.dataset.wdcDel) done(W.removeEvidence(caseData, b.dataset.wdcDel));
    else if (b.dataset.wdcDoc) { const r = draftWorkDisabilityDoc(b.dataset.wdcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.wdcOpen) { wrap.closest("dialog")?.close(); ({ ssa: () => openDisabilityAppeal?.(), health: () => openHealthAppeal?.(), deadlines: () => openDeadlines?.() })[b.dataset.wdcOpen]?.(); }
  });
  await openDialog({ title: "Disability benefits through work", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
