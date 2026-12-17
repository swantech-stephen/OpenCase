// Function Module: Disaster assistance (#958). The FEMA registration, each decision letter with its reason, the
// documents that answer it (exhibits), the 60-day appeal dates and drafts. Logic in disaster-aid.js.
window.femaEsc = function femaEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the appeal for one decision ("appeal", with id) or a request for a copy of the FEMA file ("file") */
window.draftDisasterAidDoc = function draftDisasterAidDoc(which = "appeal", id = "") {
  const D = DisasterAid, t = D.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  let title, html;
  if (which === "appeal") {
    const x = t.decisions.find(d => d.id === id) || t.decisions.find(d => D.status(d).kind === "open");
    if (!x) return { error: "Add the decision letter first." };
    title = `FEMA appeal: decision of ${x.letterOn}`; html = D.appealHtml(caseData, x.id, { name, label });
  } else if (which === "file") { title = `Request for my FEMA file${t.registrationId ? `: ${t.registrationId}` : ""}`; html = D.fileRequestHtml(caseData, { name }); }
  else return { error: "Document is appeal or file." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files documents as exhibits tagged with the decision and links them to it */
window.addDisasterAidFiles = async function addDisasterAidFiles(id, files) {
  const D = DisasterAid, x = D.read(caseData).decisions.find(d => d.id === id);
  if (!x || !files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) {
    CaseDocs.addTag(caseData, ex, D.tagOf(x));
    ex.disasterAid = { id: x.id, reason: x.reason, at: new Date().toISOString() };
  }
  D.attachDocs(caseData, id, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderDisasterAid = function renderDisasterAid(wrap) {
  const D = DisasterAid, e = femaEsc, t = D.read(caseData);
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-fema="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(typeof l === "string" ? l : l.label)}</option>`).join("");
  const labels = list => list.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ");
  wrap.innerHTML = `
    <h4 class="fema-first">Registration</h4>
    <div class="fema-grid">
      <label>Registration number <input class="field-input" data-fema="registrationId" value="${e(t.registrationId)}"></label>
      <label>Disaster number <input class="field-input" data-fema="disasterNo" value="${e(t.disasterNo)}" placeholder="DR-4xxx"></label>
      <label class="fema-wide">Damaged home address <input class="field-input" data-fema="address" value="${e(t.address)}"></label>
      ${d("appliedOn", "Registered on")}${d("inspectedOn", "Inspected on")}
      <label>Insurance company <input class="field-input" data-fema="insurer" value="${e(t.insurer)}"></label>
      ${d("insuranceDecisionOn", "Insurance decided on")}${d("insuranceSentOn", "Insurance sent to FEMA")}${d("fileRequestedOn", "Asked for my file on")}
    </div>
    <h4>Decision letters</h4>
    ${t.decisions.length ? `<ul class="fema-list">${t.decisions.map(x => {
      const f = k => `data-fema-dec="${e(x.id)}" data-field="${k}"`, s = D.status(x), R = D.REASONS[x.reason];
      const badge = s.kind === "open" ? `Appeal by ${e(s.due)} · ${s.left} day${s.left === 1 ? "" : "s"} left` : s.kind === "late" ? `Appeal date passed ${e(s.due)}` : s.kind === "appealed" ? `Appealed ${e(x.appealedOn)}` : "Nothing to appeal";
      return `<li class="fema-entry fema-${s.kind}" data-id="${e(x.id)}">
        <div class="fema-head"><strong>${e(x.id)}</strong><span class="fema-badge">${badge}</span></div>
        <div class="fema-grid">
          <label>Letter dated <input type="date" class="field-input" ${f("letterOn")} value="${e(x.letterOn)}"></label>
          <label>Program <select class="field-input" ${f("program")}>${opts(D.PROGRAMS, x.program)}</select></label>
          <label>Result <select class="field-input" ${f("result")}>${opts(D.RESULTS, x.result)}</select></label>
          <label>Amount ($) <input class="field-input" inputmode="decimal" ${f("amount")} value="${x.amount ? (x.amount / 100).toFixed(2) : ""}"></label>
          <label class="fema-wide">Reason <select class="field-input" ${f("reason")}>${opts(D.REASONS, x.reason)}</select></label>
          <label class="fema-wide">Details (the letter's words) <input class="field-input" ${f("details")} value="${e(x.details)}"></label>
          <label>Appealed on <input type="date" class="field-input" ${f("appealedOn")} value="${e(x.appealedOn)}"></label>
        </div>
        ${R.plain ? `<p class="fema-plain">${e(R.plain)}</p>` : ""}
        <p class="fema-fix">What usually answers it: ${R.fix.map(e).join("; ")}.</p>
        <div class="fema-docs"><span>Documents: ${x.docs.length ? labels(x.docs) : "none yet"}</span>
          <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="fema-files" aria-label="Documents for ${e(x.id)}"></label>
          ${D.status(x).kind !== "none" ? `<button type="button" class="btn btn-sm btn-primary" data-fema-appeal>Draft appeal</button>` : ""}
          <button type="button" class="btn btn-sm" data-fema-remove aria-label="Remove ${e(x.id)}">Remove</button></div></li>`;
    }).join("")}</ul>` : `<p class="fema-empty">Add each letter FEMA sends. Most say "ineligible" for a reason a document can fix.</p>`}
    <div class="fema-add"><label>New letter dated <input type="date" class="field-input" data-new-fema="letterOn"></label>
      <label>Reason <select class="field-input" data-new-fema="reason">${opts(D.REASONS, "insurance")}</select></label>
      <button type="button" class="btn" data-fema-add>Add decision letter</button></div>
    <div class="fema-actions"><button type="button" class="btn" data-fema-doc="file">Draft: request my FEMA file</button></div>
    <div class="fema-links"><button type="button" class="btn-link" data-fema-open="insurance">Insurance claim</button><button type="button" class="btn-link" data-fema-open="unemployment">Unemployment appeal</button><button type="button" class="btn-link" data-fema-open="deadlines">Deadlines</button></div>
    <div class="fema-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDisasterAid = async function openDisasterAid() {
  const D = DisasterAid, wrap = document.createElement("div");
  wrap.className = "disaster-aid";
  const draw = () => renderDisasterAid(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".fema-files")) {
      const n = await addDisasterAidFiles(x.closest(".fema-entry").dataset.id, x.files);
      notify(`Added ${n} document${n === 1 ? "" : "s"}.`, "info");
      draw(); return;
    }
    if (x.dataset.fema) done(D.set(caseData, { [x.dataset.fema]: x.value }));
    else if (x.dataset.femaDec) { if (x.dataset.field === "letterOn" && !x.value) return; done(D.updateDecision(caseData, x.dataset.femaDec, { [x.dataset.field]: x.value })); }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const id = b.closest(".fema-entry")?.dataset.id;
    if ("femaAdd" in b.dataset) { const f = {}; wrap.querySelectorAll("[data-new-fema]").forEach(i => { f[i.dataset.newFema] = i.value; }); done(D.addDecision(caseData, f)); }
    else if ("femaRemove" in b.dataset) done(D.removeDecision(caseData, id));
    else if ("femaAppeal" in b.dataset || b.dataset.femaDoc) { const r = draftDisasterAidDoc(b.dataset.femaDoc || "appeal", id); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.femaOpen) { wrap.closest("dialog")?.close(); ({ insurance: () => openInsuranceClaim?.(), unemployment: () => openUnemploymentAppeal?.(), deadlines: () => openDeadlines?.() })[b.dataset.femaOpen]?.(); }
  });
  await openDialog({ title: "Disaster assistance (FEMA)", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
