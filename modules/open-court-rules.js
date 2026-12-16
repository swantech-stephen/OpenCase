// Court rules (#529): the court's page and word limits, format and required sections, read from its local rules or the
// judge's standing order, and checked against a draft. The logic is in court-rules.js.
const crEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.addCourtRule = function addCourtRule(fields) {
  const out = CourtRules.add(caseData, fields);
  if (!out.error) saveCaseState();
  return out;
};

window.removeCourtRule = function removeCourtRule(id) {
  const ok = CourtRules.remove(caseData, id);
  if (ok) saveCaseState();
  return ok;
};

/** Rules suggested from a case document (local rules, standing order), not yet added */
window.suggestCourtRules = function suggestCourtRules(docId) {
  const doc = CaseDocs.all(caseData).find(d => d.id === docId || d.name === docId);
  if (!doc) return { error: "Choose the local rules or standing order document." };
  const text = (doc.pages || []).map(p => p.rawText || p.text || "").join("\n");
  const have = new Set(CourtRules.list(caseData).map(r => `${r.kind}|${r.filingType}|${r.max || r.min || r.value}`));
  return { doc: doc.name, rules: CourtRules.suggest(text, doc.name).filter(r => !have.has(`${r.kind}|${r.filingType}|${r.max || r.min || r.value}`)) };
};

/** Checks a draft (the open one by default) against the court rules */
window.checkDraftCourtRules = function checkDraftCourtRules(draftId) {
  if (typeof flushActiveDraft === "function" && !draftId) flushActiveDraft();
  const id = draftId || activeDraftId;
  const draft = (caseData.drafts || []).find(d => d.id === id) || (draftId ? null : (caseData.drafts || [])[0]);
  if (!draft) return { error: "Open a draft first." };
  return { draft: draft.title, ...CourtRules.check(CourtRules.list(caseData), draft) };
};

const courtRuleLabel = r => {
  const K = CourtRules.KINDS[r.kind];
  const v = r.kind === "pages" || r.kind === "words" ? `${r.max} ${K.unit}` : r.kind === "fontSize" ? `${r.min} pt` : r.value;
  return `${K.label}: ${v}${r.filingType !== "any" ? ` (${CourtRules.FILING_TYPES[r.filingType].toLowerCase()})` : ""}`;
};

window.showDraftCourtRules = async function showDraftCourtRules() {
  const out = checkDraftCourtRules();
  if (out.error) return notify(out.error, "error");
  const box = document.createElement("div");
  box.className = "cr";
  box.innerHTML = `<p><strong>${crEsc(out.draft)}</strong>: about ${out.counts.pages} page${out.counts.pages === 1 ? "" : "s"}, ${out.counts.words.toLocaleString("en-US")} words (counted from the title to the signature), ${crEsc(out.format.font || "default font")} ${out.format.fontSize} pt, ${crEsc(out.format.spacing)}-spaced.</p>
    ${out.results.length ? `<ul class="cr-results">${out.results.map(x => `<li class="${x.ok ? "cr-ok" : "cr-bad"}"><span class="cr-mark" aria-hidden="true">${x.ok ? "✓" : "!"}</span> <strong>${crEsc(courtRuleLabel(x.rule))}</strong> ${crEsc(x.message)}${x.rule.source ? ` <span class="field-hint">${crEsc(x.rule.source)}</span>` : ""}</li>`).join("")}</ul>`
      : `<p class="muted">No court rules apply to this draft yet. Add them under Court rules (Motions menu).</p>`}
    <p class="field-hint">Pages are estimated; print to PDF to count exactly. ${crEsc(CourtRules.CHECK)}</p>`;
  await openDialog({ title: "Court rules check", content: box, actions: [{ label: "Court rules", value: "rules" }, { label: "Close", value: "close", variant: "primary" }] })
    .then(v => { if (v === "rules") openCourtRules(); });
  return out;
};

window.openCourtRules = function openCourtRules() {
  const C = CourtRules;
  const wrap = document.createElement("div");
  wrap.className = "cr";
  let suggested = null;
  const docs = () => CaseDocs.all(caseData).filter(d => (d.pages || []).length);
  const draw = () => {
    const rules = C.list(caseData);
    wrap.innerHTML = `<p class="field-hint">Courts strike filings that run over the page limit, use the wrong font or leave out what the judge's standing order requires. Enter your court's rules once; the editor's <strong>Court rules check</strong> compares each draft.</p>
      <h3 class="cr-h">Your court's rules</h3>
      ${rules.length ? `<ul class="cr-list">${rules.map(r => `<li><strong>${crEsc(r.id)}</strong> ${crEsc(courtRuleLabel(r))}${r.source ? ` <span class="field-hint">${crEsc(r.source)}</span>` : ""}${r.quote ? `<br><q class="cr-quote">${crEsc(r.quote)}</q>` : ""} <button type="button" class="btn btn-sm cr-remove" data-id="${crEsc(r.id)}">Remove</button></li>`).join("")}</ul>` : `<p class="muted">None yet.</p>`}
      <h3 class="cr-h">Read them from a document</h3>
      ${docs().length ? `<div class="cr-row"><select class="field-input" name="doc" aria-label="Local rules or standing order">${docs().map(d => `<option value="${crEsc(d.id)}">${crEsc(d.name)}</option>`).join("")}</select>
        <button type="button" class="btn cr-suggest">Find rules in it</button></div>` : `<p class="muted">Upload the local rules or the judge's standing order first (as any document).</p>`}
      ${suggested ? (suggested.rules.length ? `<ul class="cr-sugg">${suggested.rules.map((r, i) => `<li><strong>${crEsc(courtRuleLabel(r))}</strong><br><q class="cr-quote">${crEsc(r.quote)}</q><br><button type="button" class="btn btn-sm btn-primary cr-accept" data-i="${i}">Add</button></li>`).join("")}</ul>` : `<p class="muted">No new rules found in ${crEsc(suggested.doc)}. Add them by hand below.</p>`) : ""}
      <h3 class="cr-h">Add a rule by hand</h3>
      <div class="cr-grid">
        <label>Rule <select class="field-input" name="kind">${Object.entries(C.KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("")}</select></label>
        <label>Applies to <select class="field-input" name="filingType">${Object.entries(C.FILING_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        <label>Limit, size or text <input class="field-input" name="value" placeholder="25, 12, Times New Roman, double, Certificate of conference"></label>
        <label>Source <input class="field-input" name="source" placeholder="LR 7.1(D), standing order ¶ 4"></label>
      </div>
      <button type="button" class="btn btn-primary cr-add">Add the rule</button>
      <p class="field-hint">${crEsc(C.CHECK)}</p>`;
  };
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const v = n => wrap.querySelector(`[name=${n}]`)?.value || "";
    if (b.matches(".cr-remove")) removeCourtRule(b.dataset.id);
    else if (b.matches(".cr-suggest")) { suggested = suggestCourtRules(v("doc")); if (suggested.error) { notify(suggested.error, "error"); suggested = null; } }
    else if (b.matches(".cr-accept")) {
      const r = suggested.rules.splice(Number(b.dataset.i), 1)[0];
      const out = addCourtRule(r);
      if (out.error) return notify(out.error, "error");
    } else if (b.matches(".cr-add")) {
      const kind = v("kind"), value = v("value");
      const out = addCourtRule({ kind, filingType: v("filingType"), source: v("source"), max: value, min: value, value });
      if (out.error) return notify(out.error, "error");
    } else return;
    draw();
  });
  draw();
  openDialog({ title: "Court rules", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
