// Function Module: Farm programs (#1087). Program paperwork with the county office: reports, sign-ups, conservation
// contracts with practices and payments, loans; a checklist from the farm's own records; cover letter, more time and
// reconsideration drafts. Logic in farm-programs.js.
window.fpEsc = function fpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Documents tagged farm-programs */
window.farmProgramDocs = function farmProgramDocs() { return CaseDocs.exhibits(caseData).filter(ex => (ex.tags || []).includes(FarmPrograms.TAG)); };

/** Drafts the cover letter ("cover"), a request for more time ("extension") or a reconsideration request ("reconsider") */
window.draftFarmProgramDoc = function draftFarmProgramDoc(id, which = "cover", opts = {}) {
  const F = FarmPrograms, x = F.read(caseData).programs.find(y => y.id === id); if (!x) return { error: `No program ${id}.` };
  const name = getDocumentContext?.().activeParty?.name || "";
  const enclosed = opts.enclosed || farmProgramDocs().map(d => d.title || d.name || d.id);
  const [title, html] = which === "cover" ? [`Cover letter: ${x.name}`, F.coverLetterHtml(caseData, id, { name, enclosed })]
    : which === "extension" ? [`Request for more time: ${x.name}`, F.extensionHtml(caseData, id, { name, practice: opts.practice, reason: opts.reason })]
    : which === "reconsider" ? [`Request for reconsideration: ${x.name}`, F.reconsiderationHtml(caseData, id, { name, reason: opts.reason })] : [];
  if (!title) return { error: "Document is cover, extension or reconsider." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.addFarmProgramDocs = async function addFarmProgramDocs(files) {
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, FarmPrograms.TAG);
  saveCaseState(); renderAll();
  return added.length;
};

window.renderFarmPrograms = function renderFarmPrograms(wrap, pick) {
  const F = FarmPrograms, e = fpEsc, t = F.read(caseData), A = F.analysis(caseData), x = t.programs.find(y => y.id === pick), docs = farmProgramDocs();
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  let editor = "";
  if (x) {
    const f = (k, l, type = "text") => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "num" ? 'inputmode="numeric"' : ""} class="field-input" data-fpg="${k}" value="${e(x[k] || "")}"></label>`;
    const fields = window.FarmLogs && caseData.farm ? FarmLogs.state(caseData).fields : [];
    editor = `<div class="fp-editor">
      <div class="fp-grid">${f("name", "Program")}${f("number", "Application or contract number")}<label>Agency <select class="field-input" data-fpg="agency">${opts(F.AGENCIES, x.agency)}</select></label><label>Kind <select class="field-input" data-fpg="kind">${opts(F.KINDS, x.kind)}</select></label>
        ${f("dueOn", "Sign-up or report due", "date")}<label>Status <select class="field-input" data-fpg="status">${opts(F.STATUS, x.status)}</select></label>
        ${x.status === "denied" ? f("decisionOn", "Decision on", "date") + f("appealDays", "Days to ask again (from the letter)", "num") : ""}</div>
      ${fields.length ? `<div class="fp-fields"><span>Fields:</span>${fields.map(fl => `<label><input type="checkbox" data-fp-field="${e(fl.id)}"${x.fieldIds.includes(fl.id) ? " checked" : ""}> ${e(fl.name)}</label>`).join("")}</div>` : ""}
      <h4>Checklist</h4>
      <ul class="fp-check">${F.checklist(caseData, x.id, { docs: docs.length }).map(i => `<li class="${i.have ? "fp-have" : "fp-need"}"><span aria-hidden="true">${i.have ? "✓" : "○"}</span> ${e(i.item)}${i.detail ? ` <small>${i.have || i.detail === "none yet" ? "" : "missing: "}${e(i.detail)}</small>` : ""}</li>`).join("")}</ul>
      <h4>Practices</h4>
      <ul class="fp-list">${x.practices.map(z => `<li class="${A.overdue.includes(z.id) ? "fp-flagged" : ""}"><span><strong>${e(z.name)}</strong>${z.dueOn ? ` · due ${e(z.dueOn)}` : ""}${z.payment ? ` · ${e(F.money(z.payment))}` : ""}</span>
        <label class="fp-done">Done on <input type="date" class="field-input" data-fp-done="${e(z.id)}" value="${e(z.doneOn)}" aria-label="${e(z.name)} done on"></label><button type="button" class="btn btn-sm" data-fp-del="${e(z.id)}" aria-label="Remove ${e(z.name)}">Remove</button></li>`).join("") || `<li class="fp-empty">None yet.</li>`}</ul>
      <div class="fp-add"><input class="field-input" id="fpPrName" placeholder="Cover crop" aria-label="Practice"><input type="date" class="field-input" id="fpPrDue" aria-label="Practice due"><input class="field-input" id="fpPrPay" inputmode="decimal" placeholder="Payment ($)" aria-label="Practice payment"><button type="button" class="btn btn-sm" data-fp-act="practice">Add practice</button></div>
      <h4>Payments received <small>${e(F.money(A.received[x.id]))} of ${e(F.money(A.expected[x.id]))} expected</small></h4>
      <ul class="fp-list">${x.payments.map(z => `<li><span>${z.on ? `<strong>${e(z.on)}</strong> · ` : ""}${e(F.money(z.amount))}${z.note ? ` · ${e(z.note)}` : ""}</span><button type="button" class="btn btn-sm" data-fp-del="${e(z.id)}" aria-label="Remove payment ${e(z.id)}">Remove</button></li>`).join("") || `<li class="fp-empty">None yet.</li>`}</ul>
      <div class="fp-add"><input type="date" class="field-input" id="fpPayOn" aria-label="Payment date"><input class="field-input" id="fpPayAmt" inputmode="decimal" placeholder="Amount ($)" aria-label="Payment amount"><input class="field-input" id="fpPayNote" placeholder="Note" aria-label="Payment note"><button type="button" class="btn btn-sm" data-fp-act="payment">Add payment</button></div>
      <div class="fp-actions"><button type="button" class="btn btn-primary" data-fp-doc="cover">Draft: cover letter</button><button type="button" class="btn" data-fp-doc="extension">Draft: ask for more time</button><button type="button" class="btn" data-fp-doc="reconsider"${x.status === "denied" ? "" : " disabled"}>Draft: reconsideration</button><button type="button" class="btn btn-sm" data-fp-del="${e(x.id)}">Remove program</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <p class="field-hint">Keeps your program paperwork, dates and payments in one place. It doesn't say whether you qualify or which program to pick; ask your county office.</p>
    <div class="fp-grid"><label>County office <input class="field-input" data-fp="office" value="${e(t.office)}"></label><label>Office phone or email <input class="field-input" data-fp="officeContact" value="${e(t.officeContact)}"></label><label>Farm number <input class="field-input" data-fp="farmNumber" value="${e(t.farmNumber)}"></label></div>
    <h4>Programs</h4>
    <ul class="fp-list">${t.programs.map(g => `<li class="${g.id === pick ? "fp-picked" : ""}${A.overdue.includes(g.id) || g.practices.some(z => A.overdue.includes(z.id)) ? " fp-flagged" : ""}"><button type="button" class="btn-link" data-fp-pick="${e(g.id)}">${e(g.name)}</button><span>${e(F.KINDS[g.kind])} · ${e(F.STATUS[g.status])}${g.dueOn ? ` · ${e(g.dueOn)}` : ""}</span></li>`).join("") || `<li class="fp-empty">None yet.</li>`}</ul>
    <div class="fp-add"><input class="field-input" id="fpName" placeholder="Acreage report, EQIP contract…" aria-label="Program name"><select class="field-input" id="fpKind" aria-label="Program kind">${opts(F.KINDS, "signup")}</select><input type="date" class="field-input" id="fpDue" aria-label="Program due"><button type="button" class="btn btn-sm" data-fp-act="program">Add program</button></div>
    ${editor}
    <div class="fp-docs"><span>${docs.length ? `<strong>Documents: ${docs.map(d => e(d.id)).join(", ")}</strong>` : "Add forms, maps, contracts, receipts and letters."}</span><label class="btn btn-sm">Add documents<input type="file" multiple hidden class="fp-files" aria-label="Farm program documents"></label></div>
    <div class="fp-warn">${F.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openFarmPrograms = async function openFarmPrograms() {
  const F = FarmPrograms, wrap = document.createElement("div");
  wrap.className = "farm-programs";
  let pick = F.read(caseData).programs[0]?.id || "";
  const draw = () => renderFarmPrograms(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".fp-files")) { const n = await addFarmProgramDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.fpField) { const g = F.read(caseData).programs.find(y => y.id === pick); done(F.updateProgram(caseData, pick, { fieldIds: x.checked ? [...g.fieldIds, x.dataset.fpField] : g.fieldIds.filter(f => f !== x.dataset.fpField) })); }
    else if (x.dataset.fpDone) done(F.updatePractice(caseData, x.dataset.fpDone, { doneOn: x.value }));
    else if (x.dataset.fpg) done(F.updateProgram(caseData, pick, { [x.dataset.fpg]: x.value }));
    else if (x.dataset.fp) done(F.set(caseData, { [x.dataset.fp]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value;
    if (b.dataset.fpAct === "program") { const r = F.addProgram(caseData, { name: v("fpName"), kind: v("fpKind"), dueOn: v("fpDue") }); if (r.program) pick = r.program.id; done(r); }
    else if (b.dataset.fpAct === "practice") done(F.addPractice(caseData, pick, { name: v("fpPrName"), dueOn: v("fpPrDue"), payment: v("fpPrPay") }));
    else if (b.dataset.fpAct === "payment") done(F.addPayment(caseData, pick, { on: v("fpPayOn"), amount: v("fpPayAmt"), note: v("fpPayNote") }));
    else if (b.dataset.fpPick) { pick = b.dataset.fpPick; draw(); }
    else if (b.dataset.fpDel) { if (done(F.remove(caseData, b.dataset.fpDel)) && b.dataset.fpDel === pick) { pick = F.read(caseData).programs[0]?.id || ""; draw(); } }
    else if (b.dataset.fpDoc) { const r = draftFarmProgramDoc(pick, b.dataset.fpDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Farm programs", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
