// Function Module: On probation (#1062). The case and term, conditions with progress, check-ins, violation notices,
// documents (exhibits) and drafts. Logic in probation.js.
window.probEsc = function probEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a compliance summary ("summary"), a letter to the officer ("officer") or an early termination outline ("early") */
window.draftProbationDoc = function draftProbationDoc(which = "summary") {
  const P = Probation, t = P.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "summary" ? [`Probation compliance summary${t.caseNumber ? `: ${t.caseNumber}` : ""}`, P.summaryHtml(caseData, { name })]
    : which === "officer" ? [`Letter to probation officer${t.officer ? `: ${t.officer}` : ""}`, P.officerLetterHtml(caseData, { name })]
    : which === "early" ? [`Outline: motion for early termination of probation`, P.earlyTerminationHtml(caseData)] : [];
  if (!title) return { error: "Document is summary, officer or early." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files receipts, sign-in sheets, certificates and notices as exhibits tagged probation */
window.addProbationDocs = async function addProbationDocs(files) {
  const P = Probation;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, P.TAG); ex.probation = { at: new Date().toISOString() }; }
  P.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderProbation = function renderProbation(wrap) {
  const P = Probation, e = probEsc, t = P.read(caseData), A = P.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-prob="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-prob="${k}" value="${e(t[k])}"></label>`;
  const n = (k, l) => `<label>${l} <input class="field-input" inputmode="numeric" data-prob="${k}" value="${t[k] || ""}"></label>`;
  const del = id => `<button type="button" class="btn btn-sm" data-prob-del="${e(id)}" aria-label="Remove ${e(id)}">Remove</button>`;
  wrap.innerHTML = `
    <h4 class="prob-first">The case</h4>
    <div class="prob-grid">${txt("caseNumber", "Case number")}${txt("court", "Court")}${txt("county", "County")}${txt("state", "State", "FL")}${d("sentencedOn", "Sentenced on")}${n("termMonths", "Term (months)")}${d("endsOn", "Ends on (if different)")}
      ${txt("officer", "Probation officer")}${txt("officerContact", "Officer's phone or email")}</div>
    ${A.endsOn ? `<p class="prob-total">Ends <strong>${e(A.endsOn)}</strong>${A.elapsed ? ` · ${A.elapsed}% served` : ""}${A.earlyOn ? ` · early termination may be possible from <strong>${e(A.earlyOn)}</strong>` : ""}</p><div class="prob-bar" role="img" aria-label="${A.elapsed}% of the term served"><span style="width:${A.elapsed}%"></span></div>` : ""}
    <h4>Early termination</h4>
    <div class="prob-grid">${n("earlyMonths", "Possible after (months)")}${txt("earlyRule", "The rule (from your state)", "After half the term with all conditions met")}</div>
    <h4>Conditions</h4>
    <ul class="prob-list">${A.conditions.map(x => `<li class="${x.met ? "prob-met" : x.overdue || x.behind ? "prob-behind" : ""}"><span><strong>${e(x.what)}</strong> · ${e(x.label)}${x.dueOn ? ` · due ${e(x.dueOn)}` : ""}${x.overdue ? " · <em>overdue</em>" : x.behind ? " · <em>behind</em>" : ""}${x.counted ? `<span class="prob-bar prob-bar-sm" aria-hidden="true"><span style="width:${x.pct}%"></span></span>` : ""}</span>
      <span class="prob-row-actions">${x.counted && !x.met ? `<input class="field-input prob-add-amt" inputmode="decimal" data-prob-amt="${e(x.id)}" placeholder="${x.kind === "money" ? "$" : P.COUNTED[x.kind]}" aria-label="Add to ${e(x.what)}"><button type="button" class="btn btn-sm" data-prob-progress="${e(x.id)}">Add</button>` : ""}${!x.counted ? `<button type="button" class="btn btn-sm" data-prob-met="${e(x.id)}">${x.met ? "Not met" : "Mark met"}</button>` : ""}${del(x.id)}</span></li>`).join("") || `<li class="prob-empty">Add each condition from your probation order.</li>`}</ul>
    <div class="prob-add"><select class="field-input" id="probKind" aria-label="Condition kind">${Object.entries(P.KINDS).map(([v, x]) => `<option value="${v}">${e(x)}</option>`).join("")}</select><input class="field-input" id="probWhat" placeholder="Community service at the food bank" aria-label="Condition"><input class="field-input" inputmode="decimal" id="probNeeded" placeholder="How many (hours, sessions, $)" aria-label="How many"><input type="date" class="field-input" id="probDue" aria-label="Condition due"><button type="button" class="btn btn-sm" data-prob-act="condition">Add condition</button></div>
    <h4>Check-ins</h4>
    <ul class="prob-list">${t.checkIns.map(x => `<li><span><strong>${e(x.on)}</strong>${x.note ? ` · ${e(x.note)}` : ""}</span><span class="prob-row-actions"><label class="prob-check"><input type="checkbox" data-prob-ci="${e(x.id)}"${x.done ? " checked" : ""}> Done</label>${del(x.id)}</span></li>`).join("") || `<li class="prob-empty">No check-ins yet.</li>`}</ul>
    <div class="prob-add"><input type="date" class="field-input" id="probCiOn" aria-label="Check-in date"><input class="field-input" id="probCiNote" placeholder="Bring pay stubs" aria-label="Check-in note"><button type="button" class="btn btn-sm" data-prob-act="checkin">Add check-in</button></div>
    <h4>Violation notices</h4>
    <ul class="prob-list">${t.violations.map(x => `<li class="${x.result ? "" : "prob-behind"}"><span>${x.noticeOn ? `<strong>${e(x.noticeOn)}</strong> · ` : ""}${e(x.what)}${x.hearingOn ? ` · hearing ${e(x.hearingOn)}` : ""}${x.result ? ` · ${e(x.result)}` : ""}</span><span class="prob-row-actions">${x.result ? "" : `<input class="field-input" data-prob-vr="${e(x.id)}" placeholder="Result" aria-label="Result of ${e(x.id)}">`}${del(x.id)}</span></li>`).join("") || `<li class="prob-empty">None.</li>`}</ul>
    <div class="prob-add"><input type="date" class="field-input" id="probVOn" aria-label="Notice date"><input class="field-input" id="probVWhat" placeholder="Missed a check-in" aria-label="What the notice says"><label class="prob-mini">Hearing <input type="date" class="field-input" id="probVHearing" aria-label="Hearing date"></label><button type="button" class="btn btn-sm" data-prob-act="violation">Add notice</button></div>
    <div class="prob-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the probation order, receipts, sign-in sheets and certificates."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="prob-files" aria-label="Probation documents"></label></div>
    <div class="prob-actions"><button type="button" class="btn btn-primary" data-prob-doc="summary">Draft: compliance summary</button><button type="button" class="btn" data-prob-doc="officer">Draft: letter to the officer</button><button type="button" class="btn" data-prob-doc="early">Draft: early termination outline</button></div>
    <div class="prob-links"><button type="button" class="btn-link" data-prob-open="debt">Court fines and fees</button><button type="button" class="btn-link" data-prob-open="record">Clear a record</button><button type="button" class="btn-link" data-prob-open="deadlines">Deadlines</button></div>
    <div class="prob-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openProbation = async function openProbation() {
  const P = Probation, wrap = document.createElement("div");
  wrap.className = "probation";
  const draw = () => renderProbation(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".prob-files")) { const n = await addProbationDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.probCi) done(P.markCheckIn(caseData, x.dataset.probCi, x.checked));
    else if (x.dataset.probVr) { if (x.value.trim()) done(P.updateViolation(caseData, x.dataset.probVr, { result: x.value })); }
    else if (x.dataset.prob) done(P.set(caseData, { [x.dataset.prob]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.probAct === "condition") done(P.addCondition(caseData, { kind: v("probKind"), what: v("probWhat"), needed: v("probNeeded"), dueOn: v("probDue") }));
    else if (b.dataset.probAct === "checkin") done(P.addCheckIn(caseData, { on: v("probCiOn"), note: v("probCiNote") }));
    else if (b.dataset.probAct === "violation") done(P.addViolation(caseData, { noticeOn: v("probVOn"), what: v("probVWhat"), hearingOn: v("probVHearing") }));
    else if (b.dataset.probProgress) done(P.progress(caseData, b.dataset.probProgress, { add: wrap.querySelector(`[data-prob-amt="${b.dataset.probProgress}"]`).value }));
    else if (b.dataset.probMet) { const x = P.read(caseData).conditions.find(y => y.id === b.dataset.probMet); done(P.progress(caseData, b.dataset.probMet, { met: !x?.met })); }
    else if (b.dataset.probDel) done(P.remove(caseData, b.dataset.probDel));
    else if (b.dataset.probDoc) { const r = draftProbationDoc(b.dataset.probDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.probOpen) { wrap.closest("dialog")?.close(); ({ debt: () => openCourtDebt?.(), record: () => openRecordRestriction?.(), deadlines: () => openDeadlines?.() })[b.dataset.probOpen]?.(); }
  });
  await openDialog({ title: "On probation", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
