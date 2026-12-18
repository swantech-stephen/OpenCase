// Function Module: Housing voucher or public housing termination hearing (#1038). The notice, hearing dates, VAWA and
// disability facts, points for the hearing, documents (exhibits) and drafts. Logic in housing-hearing.js.
window.phhEsc = function phhEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a hearing request ("request"), a file review request ("file") or a hearing statement ("statement") */
window.draftHousingHearingDoc = function draftHousingHearingDoc(which = "request") {
  const H = HousingHearing, name = getDocumentContext?.().activeParty?.name || "";
  const map = { request: ["Request for informal hearing", H.requestHtml], file: ["Request to review my housing file", H.fileHtml], statement: ["Statement for housing hearing", H.statementHtml] };
  if (!map[which]) return { error: "Document is request, file or statement." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the notice, lease, income papers, letters and proof as exhibits tagged housing-hearing */
window.addHousingHearingDocs = async function addHousingHearingDocs(files) {
  const H = HousingHearing;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, H.TAG); ex.housingHearing = { at: new Date().toISOString() }; }
  H.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderHousingHearing = function renderHousingHearing(wrap) {
  const H = HousingHearing, e = phhEsc, h = H.read(caseData), A = H.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const f = (k, l, type = "text") => `<label class="phh-mini">${l}<input${type === "date" ? ' type="date"' : ""}${type === "num" ? ' inputmode="numeric"' : ""} class="field-input" data-phh-field="${k}" value="${e(k === "requestDays" ? h.requestDays || "" : h[k])}"></label>`;
  const s = (k, l, map) => `<label class="phh-mini">${l}<select class="field-input" data-phh-field="${k}">${opts(map, h[k])}</select></label>`;
  const c = (k, l) => `<label class="phh-check"><input type="checkbox" data-phh-field="${k}"${h[k] ? " checked" : ""}> ${l}</label>`;
  const flag = (on, x) => (on ? ` <em class="phh-near">${x}</em>` : "");
  wrap.innerHTML = `
    <div class="phh-fields">${f("authority", "Housing authority")}${s("program", "Program", H.PROGRAMS)}${s("outcome", "Outcome", H.OUTCOMES)}</div>
    <h4>The notice${flag(A.requestNear, `ask by ${e(A.requestBy)}`)}${flag(A.requestPassed, "request time may have passed")}${flag(A.vagueNotice, "reasons or rule missing")}</h4>
    <div class="phh-fields">${f("noticeOn", "Notice dated", "date")}${f("requestDays", `Days to ask (default ${H.REQUEST_DAYS})`, "num")}${f("reasons", "Reasons given")}${f("ruleCited", "Rule cited")}</div>
    <h4>The hearing${flag(A.fileNotSeen, "file not reviewed")}</h4>
    <div class="phh-fields">${f("requestedOn", "Asked for hearing on", "date")}${f("hearingOn", "Hearing on", "date")}${f("fileReviewedOn", "Reviewed file on", "date")}
      ${c("vawa", "Domestic violence, dating violence, sexual assault or stalking is involved")}${c("disability", "A disability played a part")}${c("accommodationAsked", "Asked for an accommodation")}</div>
    <h4>Points for the hearing</h4>
    <ul class="phh-list">${h.points.map(x => `<li><div class="phh-row"><span><strong>${e(x.id)}</strong> ${e(H.KINDS[x.kind])}: ${e(x.note)}</span>
      <button type="button" class="btn btn-sm" data-phh-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="phh-empty">None yet.</li>`}</ul>
    <div class="phh-add"><label class="phh-mini">Kind<select class="field-input" id="phhKind">${opts(H.KINDS, "mitigation")}</select></label>
      <input class="field-input" id="phhNote" placeholder="The point" aria-label="The point"><button type="button" class="btn btn-sm" data-phh-act="point">Add</button></div>
    <div class="phh-docs"><span>${h.docs.length ? `<strong>Documents: ${h.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the termination notice, your lease, income papers, recertification forms, letters and anything that shows your side."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="phh-files" aria-label="Housing hearing documents"></label></div>
    <div class="phh-actions"><button type="button" class="btn btn-primary" data-phh-doc="request">Draft: hearing request</button><button type="button" class="btn" data-phh-doc="file">Draft: review my file</button><button type="button" class="btn" data-phh-doc="statement">Draft: hearing statement</button></div>
    <div class="phh-links"><button type="button" class="btn-link" data-phh-open="fair">Fair housing</button><button type="button" class="btn-link" data-phh-open="deadlines">Deadlines</button></div>
    <div class="phh-warn">${H.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openHousingHearing = async function openHousingHearing() {
  const H = HousingHearing, wrap = document.createElement("div");
  wrap.className = "housing-hearing";
  const draw = () => renderHousingHearing(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".phh-files")) { const n = await addHousingHearingDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.phhField) done(H.set(caseData, { [x.dataset.phhField]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.phhAct) {
      const r = H.addPoint(caseData, { kind: v("phhKind"), note: v("phhNote") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.phhDel) done(H.removePoint(caseData, b.dataset.phhDel));
    else if (b.dataset.phhDoc) { const r = draftHousingHearingDoc(b.dataset.phhDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.phhOpen) { wrap.closest("dialog")?.close(); ({ fair: () => openFairHousing?.(), deadlines: () => openDeadlines?.() })[b.dataset.phhOpen]?.(); }
  });
  await openDialog({ title: "Housing voucher or public housing hearing", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
