// Function Module: VA benefits decision review (#879). The decision, each issue and its evidence, the review lane,
// the dates and drafts. Logic in va-appeal.js.
window.vaaEsc = function vaaEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the statement in support of claim ("statement"), the claims file request ("cfile") or the evidence cover letter ("cover") */
window.draftVaAppealDoc = function draftVaAppealDoc(which = "statement") {
  const V = VaAppeal;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "statement" ? ["letter", "Statement in support of claim (VA)", V.statementHtml(caseData, { name })]
    : which === "cfile" ? ["letter", "Request for my VA claims file", V.cfileHtml(caseData, { name })]
    : which === "cover" ? ["letter", "Cover letter for new evidence (VA)", V.coverHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is statement, cfile or cover." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderVaAppeal = function renderVaAppeal(wrap) {
  const V = VaAppeal, e = vaaEsc, t = V.read(caseData), d = V.dates(caseData), open = V.lanesOpen(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-vaa="${k}" value="${e(t[k])}"></label>`;
  const opts = (m, v, only) => Object.entries(m).filter(([k]) => !only || only.includes(k) || k === v).map(([k, l]) => `<option value="${k}"${v === k ? " selected" : ""}>${e(typeof l === "string" ? l : l.label)}</option>`).join("");
  const due = [d.keepEffectiveBy && !t.filedOn && `File by ${d.keepEffectiveBy} to keep the effective date`, d.cavcBy && `Court appeal by ${d.cavcBy}`].filter(Boolean);
  wrap.innerHTML = `
    ${due.length ? `<p class="vaa-due">${due.map(e).join(" · ")}</p>` : ""}
    <div class="vaa-grid">${inp("veteran", "Veteran")}${inp("fileNumber", "VA file number")}${inp("decisionOn", "Decision date", "date")}
      <label>Decision was <select class="field-input" data-vaa="decisionBy"><option value="">—</option>${opts(V.FROM, t.decisionBy)}</select></label>
      <label>Review lane <select class="field-input" data-vaa="lane"><option value="">—</option>${opts(V.LANES, t.lane, open)}</select></label>
      ${inp("filedOn", "Review filed", "date")}</div>
    <div class="vaa-checks"><label class="vaa-check"><input type="checkbox" data-vaa="contested"${t.contested ? " checked" : ""}> Contested claim (two people claim the same benefit)</label></div>
    ${t.lane ? `<p class="vaa-lane"><strong>${e(V.LANES[t.lane].label)}</strong> (${e(V.LANES[t.lane].form)}): ${e(V.LANES[t.lane].needs)}</p>` : `<ul class="vaa-lanes">${open.map(k => `<li><strong>${e(V.LANES[k].label)}</strong> (${e(V.LANES[k].form)}): ${e(V.LANES[k].when)}</li>`).join("")}</ul>`}
    <h4>Issues</h4>
    <ul class="vaa-list">${t.issues.map(x => `<li data-iid="${e(x.id)}">
      <div class="vaa-row"><strong>${e(x.issue)}</strong>
        <select class="field-input" data-vaa-i="result" aria-label="Result for ${e(x.issue)}">${opts(V.RESULT, x.result)}</select>
        <input class="field-input" data-vaa-i="rating" value="${e(x.rating)}" placeholder="Rating now" aria-label="Rating now for ${e(x.issue)}">
        <input class="field-input" data-vaa-i="wanted" value="${e(x.wanted)}" placeholder="Rating wanted" aria-label="Rating wanted for ${e(x.issue)}">
        <button type="button" class="btn btn-sm" data-vaa-remove aria-label="Remove ${e(x.issue)}">Remove</button></div>
      <div class="vaa-ev">${x.evidence.map(ev => `<span class="vaa-chip">${e(ev)} <button type="button" class="btn-link" data-vaa-unev="${e(ev)}" aria-label="Remove ${e(ev)}">×</button></span>`).join("")}
        <select class="field-input" data-vaa-ev aria-label="Add evidence for ${e(x.issue)}"><option value="">Add evidence…</option>${V.EVIDENCE.filter(ev => !x.evidence.includes(ev)).map(ev => `<option>${e(ev)}</option>`).join("")}</select></div></li>`).join("") || '<li class="field-hint">Add each issue from the decision letter.</li>'}</ul>
    <div class="vaa-add"><input class="field-input" data-new="issue" placeholder="Issue (for example, tinnitus)" aria-label="Issue">
      <select class="field-input" data-new="result" aria-label="Result">${opts(V.RESULT, "denied")}</select>
      <button type="button" class="btn" data-vaa-add>Add issue</button></div>
    <div class="vaa-actions">
      <button type="button" class="btn btn-primary" data-vaa-doc="statement">Draft: statement in support</button>
      <button type="button" class="btn" data-vaa-doc="cover">Draft: evidence cover letter</button>
      <button type="button" class="btn" data-vaa-doc="cfile">Draft: claims file request</button>
      <button type="button" class="btn-link" data-vaa-open="scra">Servicemember protections</button>
      <button type="button" class="btn-link" data-vaa-open="ssd">Disability appeal (Social Security)</button>
    </div>
    <div class="vaa-warn">${V.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openVaAppeal = async function openVaAppeal() {
  const V = VaAppeal, wrap = document.createElement("div");
  wrap.className = "va-appeal";
  const draw = () => renderVaAppeal(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target, iid = x.closest("[data-iid]")?.dataset.iid;
    if (x.dataset.vaa) done(V.set(caseData, { [x.dataset.vaa]: x.type === "checkbox" ? x.checked : x.value }));
    else if (x.dataset.vaaI) done(V.updateIssue(caseData, iid, { [x.dataset.vaaI]: x.value }));
    else if ("vaaEv" in x.dataset && x.value) done(V.updateIssue(caseData, iid, { addEvidence: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const iid = b.closest("[data-iid]")?.dataset.iid || "";
    if (b.dataset.vaaDoc) { const r = draftVaAppealDoc(b.dataset.vaaDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("vaaAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".vaa-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(V.addIssue(caseData, f)); }
    else if ("vaaRemove" in b.dataset) done(V.removeIssue(caseData, iid));
    else if (b.dataset.vaaUnev) done(V.updateIssue(caseData, iid, { removeEvidence: b.dataset.vaaUnev }));
    else if (b.dataset.vaaOpen) {
      wrap.closest("dialog")?.close();
      ({ scra: () => openScra?.(), ssd: () => openDisabilityAppeal?.() })[b.dataset.vaaOpen]();
    }
  });
  await openDialog({ title: "VA benefits decision review", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
