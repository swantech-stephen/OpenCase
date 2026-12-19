// Function Module: Business records (#1101). Each business's state details, registered agent, owners, the yearly
// report, decisions (minutes or a written consent) and its licenses (kept in Dates and renewals). Logic in
// business-records.js.
window.beEsc = function beEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Puts a decision's minutes or written consent into a draft for printing and signing */
window.draftBusinessDecision = function draftBusinessDecision(id) {
  const d = BusinessRecords.read(caseData).decisions.find(x => x.id === id); if (!d) return { error: `No decision ${id}.` };
  const title = `${BusinessRecords.DECISIONS[d.kind]}: ${d.title}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${BusinessRecords.decisionHtml(caseData, id)}</div>`);
  saveCaseState();
  return { title };
};

window.addBusinessDocs = async function addBusinessDocs(files) {
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, BusinessRecords.TAG);
  saveCaseState(); renderAll();
  return added.length;
};

window.renderBusinessRecords = function renderBusinessRecords(wrap, pick) {
  const B = BusinessRecords, e = beEsc, t = B.read(caseData), x = t.entities.find(y => y.id === pick);
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  const docs = CaseDocs.exhibits(caseData).filter(ex => (ex.tags || []).includes(B.TAG));
  let editor = "";
  if (x) {
    const f = (k, l, type) => `<label>${l} <input ${type ? `type="${type}"` : ""} class="field-input" data-bef="${k}" value="${e(x[k])}"${k === "reportDue" ? ' placeholder="MM-DD"' : ""}></label>`;
    const r = B.nextReport(x), dec = t.decisions.filter(d => d.entityId === x.id).sort((a, b) => b.on.localeCompare(a.on));
    const lic = (typeof Renewals === "object" ? Renewals.list(caseData) : []).filter(l => l.who && l.who.toLowerCase() === x.name.toLowerCase());
    editor = `<div class="be-editor">
      <div class="be-grid">${f("name", "Name")}<label>Type <select class="field-input" data-bef="kind">${opts(B.KINDS, x.kind)}</select></label>${f("state", "State")}${f("number", "State ID number")}${f("formedOn", "Formed", "date")}${f("reportDue", "Yearly report due (MM-DD)")}${f("agent", "Registered agent")}${f("agentAddress", "Agent's address")}
        <label class="be-check"><input type="checkbox" data-bef-flag="agreementOnFile"${x.agreementOnFile ? " checked" : ""}> Operating agreement or bylaws on file</label></div>
      ${r ? `<p class="be-summary${r.overdue ? " be-late" : ""}">${r.year} report ${r.overdue ? "was due" : "due"} <strong>${e(r.due)}</strong> <button type="button" class="btn btn-sm" data-be-act="filed" data-year="${r.year}">Mark ${r.year} filed</button>${(x.reportsFiled || []).length ? ` · filed for ${x.reportsFiled.join(", ")}` : ""}</p>` : ""}
      <h4>Owners</h4>
      <ul class="be-list">${(x.owners || []).map(o => `<li><span><strong>${e(o.name)}</strong> · ${e(o.share)}%${o.role ? ` · ${e(o.role)}` : ""}</span><button type="button" class="btn btn-sm" data-be-owner-del="${e(o.name)}" aria-label="Remove owner ${e(o.name)}">Remove</button></li>`).join("") || `<li class="be-empty">None yet.</li>`}</ul>
      <div class="be-add"><input class="field-input" id="beOwner" placeholder="Name" aria-label="Owner name"><input class="field-input" id="beShare" inputmode="decimal" placeholder="Share (%)" aria-label="Owner share"><input class="field-input" id="beRole" placeholder="Role (member, manager)" aria-label="Owner role"><button type="button" class="btn btn-sm" data-be-act="owner">Add owner</button></div>
      <h4>Decisions</h4>
      <ul class="be-list">${dec.map(d => `<li class="${d.signed ? "" : "be-flagged"}"><span><strong>${e(d.on)}</strong> · ${e(d.title)} · ${e(B.DECISIONS[d.kind])}</span><label class="be-check"><input type="checkbox" data-be-signed="${e(d.id)}"${d.signed ? " checked" : ""}> Signed</label><button type="button" class="btn btn-sm" data-be-draft="${e(d.id)}">Print</button><button type="button" class="btn btn-sm" data-be-del="${e(d.id)}" aria-label="Remove decision ${e(d.title)}">Remove</button></li>`).join("") || `<li class="be-empty">None yet.</li>`}</ul>
      <div class="be-add be-add-decision"><select class="field-input" id="beKind" aria-label="Decision kind">${opts(B.DECISIONS, "meeting")}</select><input type="date" class="field-input" id="beOn" aria-label="Decision date"><input class="field-input" id="beTitle" placeholder="Title, like Open a bank account" aria-label="Decision title"><input class="field-input" id="bePresent" placeholder="Who took part (comma separated)" aria-label="Who took part"><textarea class="field-input" id="beText" rows="2" placeholder="What was decided" aria-label="What was decided"></textarea><button type="button" class="btn btn-sm" data-be-act="decision">Add decision</button></div>
      <h4>Licenses and permits</h4>
      <ul class="be-list">${lic.map(l => `<li><span><strong>${e(l.title)}</strong> · due ${e(l.due)}${l.number ? ` · ${e(l.number)}` : ""}</span></li>`).join("") || `<li class="be-empty">None yet. They're kept in Dates and renewals under this business's name.</li>`}</ul>
      <div class="be-add"><input class="field-input" id="beLic" placeholder="License or permit" aria-label="License name"><input type="date" class="field-input" id="beLicDue" aria-label="License due"><button type="button" class="btn btn-sm" data-be-act="license">Add license</button></div>
      <div class="be-actions"><button type="button" class="btn btn-sm" data-be-del="${e(x.id)}">Remove business</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <p class="field-hint">Keeps your business's papers and dates in one place. Check the state's business site for exact due dates and fees.</p>
    <ul class="be-list">${t.entities.map(y => `<li class="${y.id === pick ? "be-picked" : ""}"><button type="button" class="btn-link" data-be-pick="${e(y.id)}">${e(y.name)}</button><span>${e(B.KINDS[y.kind])}${y.state ? ` · ${e(y.state)}` : ""}</span></li>`).join("") || `<li class="be-empty">No businesses yet.</li>`}</ul>
    <div class="be-add"><input class="field-input" id="beName" placeholder="Business name" aria-label="Business name"><select class="field-input" id="beNewKind" aria-label="Business type">${opts(B.KINDS, "llc")}</select><button type="button" class="btn btn-sm" data-be-act="entity">Add business</button></div>
    ${editor}
    <div class="be-docs"><span>${docs.length ? `<strong>Documents: ${docs.map(d => e(d.id)).join(", ")}</strong>` : "Add the articles, operating agreement, state filings and licenses."}</span><label class="btn btn-sm">Add documents<input type="file" multiple hidden class="be-files" aria-label="Business documents"></label></div>
    <div class="be-warn">${B.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openBusinessRecords = async function openBusinessRecords() {
  const B = BusinessRecords, wrap = document.createElement("div");
  wrap.className = "business-records";
  let pick = B.read(caseData).entities[0]?.id || "";
  const draw = () => renderBusinessRecords(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const el = ev.target;
    if (el.matches(".be-files")) { const n = await addBusinessDocs(el.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (el.dataset.befFlag) done(B.updateEntity(caseData, pick, { [el.dataset.befFlag]: el.checked }));
    else if (el.dataset.beSigned) done(B.updateDecision(caseData, el.dataset.beSigned, { signed: el.checked }));
    else if (el.dataset.bef) done(B.updateEntity(caseData, pick, { [el.dataset.bef]: el.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value, act = b.dataset.beAct;
    if (act === "entity") { const r = B.addEntity(caseData, { name: v("beName"), kind: v("beNewKind") }); if (r.entity) pick = r.entity.id; done(r); }
    else if (act === "owner") done(B.setOwner(caseData, pick, { name: v("beOwner"), share: v("beShare"), role: v("beRole") }));
    else if (act === "decision") done(B.addDecision(caseData, pick, { kind: v("beKind"), on: v("beOn"), title: v("beTitle"), present: v("bePresent"), text: v("beText") }));
    else if (act === "filed") done(B.markReportFiled(caseData, pick, b.dataset.year));
    else if (act === "license") { const x = B.read(caseData).entities.find(y => y.id === pick); done(Renewals.add(caseData, { title: v("beLic"), kind: "license", due: v("beLicDue"), who: x?.name })); }
    else if (b.dataset.bePick) { pick = b.dataset.bePick; draw(); }
    else if (b.dataset.beOwnerDel) done(B.removeOwner(caseData, pick, b.dataset.beOwnerDel));
    else if (b.dataset.beDraft) { const r = draftBusinessDecision(b.dataset.beDraft); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.beDel) { const id = b.dataset.beDel; if (done(B.remove(caseData, id)) && id === pick) { pick = B.read(caseData).entities[0]?.id || ""; draw(); } }
  });
  await openDialog({ title: "Business records", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
