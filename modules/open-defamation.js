// Function Module: Defamation (#899). Each false statement with its words, place, date and why it's false; the harm;
// the time limit per statement; retraction rules; and drafts. Logic in defamation.js.
window.dfmEsc = function dfmEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the retraction demand ("retraction"), a preservation request to the platform ("preserve") or the timeline ("timeline") */
window.draftDefamationDoc = function draftDefamationDoc(which = "retraction", opts = {}) {
  const D = Defamation;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "retraction" ? ["Request to retract and remove false statements", D.retractionHtml(caseData, { name })]
    : which === "preserve" ? ["Request to preserve posts and account records", D.preserveHtml(caseData, { name, platform: opts.platform || "" })]
    : which === "timeline" ? ["Timeline of false statements", D.timelineHtml(caseData)] : [];
  if (!title) return { error: "Document is retraction, preserve or timeline." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderDefamation = function renderDefamation(wrap) {
  const D = Defamation, e = dfmEsc, t = D.read(caseData), d = D.dates(caseData), r = D.retractionRule(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-dfm="${k}" value="${e(t[k])}"></label>`;
  const limitOf = sid => (d.rows.find(x => x.id === sid) || {}).limitBy;
  wrap.innerHTML = `
    <h4 class="dfm-first">Who said it</h4>
    <div class="dfm-grid">${inp("speaker", "Name or account")}<label>Who they are <select class="field-input" data-dfm="speakerKind"><option value="">—</option>${Object.entries(D.SPEAKER).map(([o, l]) => `<option value="${o}"${t.speakerKind === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${inp("state", "State (two letters)")}${r ? inp("retractionSentOn", "Retraction request sent", "date") : ""}
      <label class="dfm-span">How it hurt you (lost job, customers, harassment) <textarea class="field-input" rows="2" data-dfm="harm">${e(t.harm)}</textarea></label></div>
    ${d.cite ? `<p class="field-hint">Time limit: ${e(d.years)} year${d.years === 1 ? "" : "s"} from each publication (${e(d.cite)}).</p>` : ""}
    <h4>The statements</h4>
    ${t.statements.length ? `<ul class="dfm-list">${t.statements.map(s => `<li class="dfm-stmt"><p class="dfm-quote">&ldquo;${e(s.words)}&rdquo;</p>
      <small>${e(s.publishedOn || "no date")} · ${e(D.KIND[s.kind])}${s.where ? ` · ${e(s.where)}` : ""}${s.seenBy ? ` · seen by ${e(s.seenBy)}` : ""}${limitOf(s.id) ? ` · time limit ${e(limitOf(s.id))}` : ""}</small>
      ${s.why ? `<br><small>False because: ${e(s.why)}</small>` : ""} <button type="button" class="btn btn-sm" data-dfm-remove="${e(s.id)}" aria-label="Remove statement">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="dfm-add">
      <textarea class="field-input dfm-span" rows="2" data-new="words" placeholder="The exact words" aria-label="Exact words"></textarea>
      <input class="field-input" data-new="where" placeholder="Where (Facebook, Yelp, a letter)" aria-label="Where it was published">
      <input class="field-input" data-new="url" placeholder="Link" aria-label="Link">
      <input type="date" class="field-input" data-new="publishedOn" aria-label="Date published">
      <select class="field-input" data-new="kind" aria-label="Written or spoken">${Object.entries(D.KIND).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-new="seenBy" placeholder="Who saw or heard it" aria-label="Who saw it">
      <input class="field-input" data-new="why" placeholder="Why it's false" aria-label="Why it's false">
      <button type="button" class="btn" data-dfm-add>Add statement</button></div>
    <div class="dfm-actions">
      <button type="button" class="btn btn-primary" data-dfm-doc="retraction">Draft: retraction demand</button>
      <button type="button" class="btn" data-dfm-doc="preserve">Draft: preservation request</button>
      <button type="button" class="btn" data-dfm-doc="timeline">Draft: timeline</button></div>
    <div class="dfm-links">
      <button type="button" class="btn-link" data-dfm-open="takedown">Get something taken down</button>
      <button type="button" class="btn-link" data-dfm-open="capture">Web capture</button>
      <button type="button" class="btn-link" data-dfm-open="preserve">Preservation letters</button></div>
    <div class="dfm-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDefamation = async function openDefamation() {
  const D = Defamation, wrap = document.createElement("div");
  wrap.className = "defamation";
  const draw = () => renderDefamation(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.dfm) done(D.set(caseData, { [x.dataset.dfm]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("dfmAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".dfm-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(D.addStatement(caseData, f)); }
    else if (b.dataset.dfmRemove) done(D.removeStatement(caseData, b.dataset.dfmRemove));
    else if (b.dataset.dfmDoc) { const r = draftDefamationDoc(b.dataset.dfmDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.dfmOpen) { wrap.closest("dialog")?.close(); ({ takedown: () => openContentTakedown?.(), capture: () => openWebCapture?.(), preserve: () => openPreservationLetters?.() })[b.dataset.dfmOpen]?.(); }
  });
  await openDialog({ title: "Defamation", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
