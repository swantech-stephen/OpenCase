// Function Module: Missing papers (#1228). For each series of papers that comes on a schedule (pay stubs, utility
// bills, loan statements) a strip of periods from the first paper to the last, the gaps highlighted, a way to say a
// period isn't missing or set how often they come, and a plain letter asking for the missing ones (a draft; nothing
// is sent). Logic in missing-papers.js.

/** The series and their gaps, as the agent tool and the dialog show them */
window.missingPapers = function missingPapers() { return MissingPapers.all(caseData); };

/** Drafts the request letter for one series: { title } or { error } */
window.draftMissingPapersLetter = function draftMissingPapersLetter(key) {
  const s = MissingPapers.all(caseData).find(x => x.key === key);
  if (!s) return { error: `No series ${key}.` };
  const ctx = window.getDocumentContext ? getDocumentContext() : {};
  const r = MissingPapers.letterHtml(s, { name: ctx.signerName || "" });
  if (r.error) return r;
  createDraft("letter", r.title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${r.html}</div>`);
  return { title: r.title };
};

window.renderMissingPapers = function renderMissingPapers(wrap) {
  const e = esc, M = MissingPapers, list = M.all(caseData);
  const strip = s => `<ol class="mp-strip" aria-label="${e(s.label)} by period">${s.periods.map(p => {
    const cls = p.papers.length ? (p.late ? "mp-late" : "mp-have") : p.notMissing ? "mp-skip" : "mp-gap";
    const what = p.papers.length ? (p.late ? "on file (came late or early)" : "on file") : p.notMissing ? "marked not missing" : "missing";
    return `<li class="mp-cell ${cls}" title="${e(`${p.label}: ${what}`)}"><span class="sr-only">${e(`${p.label}: ${what}`)}</span></li>`;
  }).join("")}</ol>`;
  wrap.innerHTML = `
    <p class="field-hint">Papers that come on a schedule, from the first one read to the last. A gap is a period with no paper: ask for it, or mark it not missing if none was issued.</p>
    ${list.length ? `<p class="mp-legend" aria-hidden="true"><span class="mp-cell mp-have"></span> on file <span class="mp-cell mp-late"></span> came late or early <span class="mp-cell mp-gap"></span> missing <span class="mp-cell mp-skip"></span> not missing</p>` : ""}
    ${list.length ? list.map(s => `<section class="mp-series" data-mp-series="${e(s.key)}">
      <div class="mp-head"><h3>${e(s.label)}</h3>
        <label>Comes <select class="field-input" data-mp-cadence="${e(s.key)}"><option value="">${s.set ? "Work it out" : `Worked out: ${e((M.CADENCES[s.cadence] || {}).label || "not sure yet")}`}</option>${Object.entries(M.CADENCES).map(([k, c]) => `<option value="${k}"${s.set && s.cadence === k ? " selected" : ""}>${e(c.label)}</option>`).join("")}</select></label></div>
      ${s.cadence ? `${strip(s)}
      <p class="mp-sum">${s.papers.length} paper${s.papers.length === 1 ? "" : "s"} over ${s.periods.length} period${s.periods.length === 1 ? "" : "s"}${s.gaps.length ? `, <strong>${s.gaps.length} missing</strong>` : ", none missing"}.</p>
      ${s.gaps.length ? `<ul class="mp-gaps">${s.gaps.map(g => `<li>${e(g.label)} <button type="button" class="btn-link" data-mp-not="${e(s.key)}" data-mp-period="${e(g.key)}">Not missing</button></li>`).join("")}</ul>
        <button type="button" class="btn btn-primary" data-mp-letter="${e(s.key)}">Ask for these</button>` : ""}
      ${s.periods.some(p => p.notMissing) ? `<p class="field-hint">Marked not missing: ${s.periods.filter(p => p.notMissing).map(p => `${e(p.label)} <button type="button" class="btn-link" data-mp-undo="${e(s.key)}" data-mp-period="${e(p.key)}">undo</button>`).join(", ")}</p>` : ""}`
      : `<p class="field-hint">Read at least two to see how often they come, or set it above.</p>`}
    </section>`).join("") : `<p class="field-hint">No pay stubs, utility bills or loan statements read yet. Read them in Read pay stubs, Utility bills or Loan statements and they show up here.</p>`}`;
};

window.openMissingPapers = async function openMissingPapers() {
  const wrap = document.createElement("div");
  wrap.className = "missing-papers";
  const draw = () => renderMissingPapers(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const k = ev.target.dataset.mpCadence;
    if (k == null) return;
    MissingPapers.setCadence(caseData, k, ev.target.value);
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.mpNot || b.dataset.mpUndo) {
      MissingPapers.setNotMissing(caseData, b.dataset.mpNot || b.dataset.mpUndo, b.dataset.mpPeriod, !!b.dataset.mpNot);
      saveCaseState(); return draw();
    }
    if (b.dataset.mpLetter) {
      const r = draftMissingPapersLetter(b.dataset.mpLetter);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}". Nothing is sent; read it over, then send it yourself.`, "success");
    }
  });
  await openDialog({ title: "Missing papers", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
