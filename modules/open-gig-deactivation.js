// Function Module: Deactivated by a gig app (#980). The account, stated reason, counter-evidence, held earnings, the
// appeal and data request, documents (exhibits) and drafts. Logic in gig-deactivation.js.
window.gigEsc = function gigEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an appeal ("appeal"), a data request ("data") or a demand for held earnings ("payment") */
window.draftGigDeactivationDoc = function draftGigDeactivationDoc(which = "appeal") {
  const G = GigDeactivation, t = G.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.platform || "platform";
  const [title, html] = which === "appeal" ? [`Deactivation appeal: ${who}`, G.appealHtml(caseData, { name })]
    : which === "data" ? [`Data request: ${who}`, G.dataHtml(caseData, { name })]
    : which === "payment" ? [`Held earnings demand: ${who}`, G.paymentHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is appeal, data or payment." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the deactivation notice, screenshots of stats, trip records and messages as exhibits tagged gig-deactivation */
window.addGigDeactivationDocs = async function addGigDeactivationDocs(files) {
  const G = GigDeactivation;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const platform = G.read(caseData).platform;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, G.TAG); ex.gigDeactivation = { platform, at: new Date().toISOString() }; }
  G.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderGigDeactivation = function renderGigDeactivation(wrap) {
  const G = GigDeactivation, e = gigEsc, t = G.read(caseData), A = G.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-gig="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-gig="${k}" value="${$(t[k])}"></label>`;
  const num = (k, l) => `<label>${l} <input class="field-input" inputmode="numeric" data-gig="${k}" value="${t[k] || (k === "jobs" ? "" : t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-gig="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-gig="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="gig-first">The account</h4>
    <div class="gig-grid">${txt("platform", "Platform", "Uber, DoorDash, Upwork")}${sel("work", "Work", G.WORK)}${txt("accountId", "Account email or ID")}${d("startedOn", "Started on")}
      ${num("jobs", "Jobs completed")}${txt("rating", "Rating", "4.92")}${d("deactivatedOn", "Deactivated on")}${sel("arbitration", "Terms require arbitration?", G.ARB)}</div>
    <h4>The reason they gave</h4>
    <div class="gig-grid">${sel("reasonKind", "Reason", G.REASONS)}<label class="gig-wide">Their words <textarea class="field-input" rows="2" data-gig="reason" placeholder="Copy the message exactly">${e(t.reason)}</textarea></label></div>
    <h4>Facts that answer it</h4>
    <ul class="gig-list">${t.evidence.map(x => `<li><span>${x.on ? `<strong>${e(x.on)}</strong> · ` : ""}${e(x.what)}</span><button type="button" class="btn btn-sm" data-gig-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="gig-empty">Nothing yet.</li>`}</ul>
    <div class="gig-add"><input type="date" class="field-input" id="gigOn" aria-label="Fact date"><input class="field-input" id="gigWhat" placeholder="Dashcam shows the rider was never in the car" aria-label="Fact"><button type="button" class="btn btn-sm" data-gig-act="evidence">Add</button></div>
    <h4>Money</h4>
    <div class="gig-grid">${amt("held", "Earnings held ($)")}${amt("weekly", "Usual weekly earnings ($)")}</div>
    ${A.lost ? `<p class="gig-total">About <strong>${e(G.money(A.lost))}</strong> in lost earnings over ${A.weeksOut} week${A.weeksOut === 1 ? "" : "s"}</p>` : ""}
    <h4>Appeal and data request</h4>
    <div class="gig-grid">${num("appealDays", "Days to appeal (from the terms)")}${d("appealSentOn", "Appeal sent")}${d("answerOn", "Answered on")}${txt("answer", "Their answer")}${d("dataAskedOn", "Data asked for")}${d("dataGotOn", "Data received")}</div>
    ${A.appealBy ? `<p class="gig-total">Appeal by <strong>${e(A.appealBy)}</strong> (estimate)</p>` : ""}
    <div class="gig-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the deactivation notice, screenshots of your stats, trip or order records and messages."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="gig-files" aria-label="Gig deactivation documents"></label></div>
    <div class="gig-actions"><button type="button" class="btn btn-primary" data-gig-doc="appeal">Draft: appeal</button><button type="button" class="btn" data-gig-doc="data">Draft: ask for my data</button>${t.held ? `<button type="button" class="btn" data-gig-doc="payment">Draft: demand held earnings</button>` : ""}</div>
    <div class="gig-links"><button type="button" class="btn-link" data-gig-open="screening">Background check report</button><button type="button" class="btn-link" data-gig-open="misclass">Misclassification</button><button type="button" class="btn-link" data-gig-open="arbitration">Arbitration</button><button type="button" class="btn-link" data-gig-open="deadlines">Deadlines</button></div>
    <div class="gig-warn">${G.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openGigDeactivation = async function openGigDeactivation() {
  const G = GigDeactivation, wrap = document.createElement("div");
  wrap.className = "gig-deactivation";
  const draw = () => renderGigDeactivation(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".gig-files")) { const n = await addGigDeactivationDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.gig) done(G.set(caseData, { [x.dataset.gig]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.gigAct === "evidence") done(G.addEvidence(caseData, { on: wrap.querySelector("#gigOn").value, what: wrap.querySelector("#gigWhat").value }));
    else if (b.dataset.gigDel) done(G.removeEvidence(caseData, b.dataset.gigDel));
    else if (b.dataset.gigDoc) { const r = draftGigDeactivationDoc(b.dataset.gigDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.gigOpen) { wrap.closest("dialog")?.close(); ({ screening: () => openScreeningReport?.(), misclass: () => openMisclassification?.(), arbitration: () => openArbitration?.(), deadlines: () => openDeadlines?.() })[b.dataset.gigOpen]?.(); }
  });
  await openDialog({ title: "Deactivated by a gig app", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
