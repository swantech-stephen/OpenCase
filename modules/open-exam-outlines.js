// Examination outlines (#542): the window to build a direct or cross outline for each witness from the record,
// check questions off as they are asked, add or remove questions, and print it. Logic in exam-outlines.js.
const eoEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.setExamKind = function setExamKind(personId, kind) {
  const r = ExamOutlines.setKind(caseData, personId, kind);
  if (!r.error) saveCaseState();
  return r;
};

window.checkExamQuestion = function checkExamQuestion(personId, qid, done) {
  const r = ExamOutlines.check(caseData, personId, qid, done);
  saveCaseState();
  return r;
};

window.noteExamQuestion = function noteExamQuestion(personId, qid, text) {
  const r = ExamOutlines.note(caseData, personId, qid, text);
  saveCaseState();
  return r;
};

window.addExamQuestion = function addExamQuestion(personId, question) {
  const r = ExamOutlines.addQuestion(caseData, personId, question);
  if (!r.error) saveCaseState();
  return r;
};

window.removeExamQuestion = function removeExamQuestion(personId, qid) {
  const r = ExamOutlines.removeQuestion(caseData, personId, qid);
  saveCaseState();
  return r;
};

window.printExamOutline = function printExamOutline(personId) {
  const outline = ExamOutlines.build(caseData, personId);
  if (outline.error) return notify(outline.error, "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print.", "error");
  const title = (caseData.caseInfo && caseData.caseInfo.caseName) || caseData.caseTitle || "";
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${eoEsc(outline.person.name)}</title><style>
    body { margin: 1in; color: #111; font-family: Georgia, serif; } h2 { font-size: 1.05em; margin-top: 1.4em; } small { color: #555; }
    li { margin: 4px 0; } @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${ExamOutlines.html(outline, title)}</body></html>`);
  w.document.close();
};

window.openExamOutlines = function openExamOutlines(personId) {
  const E = ExamOutlines;
  const list = E.witnesses(caseData);
  const wrap = document.createElement("div");
  wrap.className = "eo";
  let current = list.some(w => w.id === personId) ? personId : (list[0] && list[0].id);

  const draw = () => {
    if (!list.length) {
      wrap.innerHTML = `<p class="field-hint">${eoEsc(E.CHECK)}</p><p>Add the parties and witnesses in People first (role Party, Witness or Expert). Each one gets an outline built from the chronology, exhibits and discovery answers that mention them.</p>`;
      return;
    }
    const o = E.build(caseData, current);
    if (o.error) { wrap.innerHTML = `<p class="field-hint">${eoEsc(o.error)}</p>`; return; }
    const helps = o.elements.filter(e => e.covered);
    wrap.innerHTML = `<p class="field-hint">${eoEsc(E.CHECK)}</p>
      <div class="eo-bar">
        <label>Witness <select class="field-input eo-person">${list.map(w => `<option value="${eoEsc(w.id)}" ${w.id === current ? "selected" : ""}>${eoEsc(w.name)} (${eoEsc(w.role.toLowerCase())})</option>`).join("")}</select></label>
        <div class="eo-kind" role="group" aria-label="Kind of examination">
          <button type="button" class="btn ${o.kind === "direct" ? "btn-primary" : ""}" data-kind="direct" aria-pressed="${o.kind === "direct"}">Direct</button>
          <button type="button" class="btn ${o.kind === "cross" ? "btn-primary" : ""}" data-kind="cross" aria-pressed="${o.kind === "cross"}">Cross</button>
        </div>
        <span class="eo-count">${o.counts.done} of ${o.counts.questions} asked</span>
      </div>
      <p class="field-hint">${o.kind === "cross" ? "Short leading questions, one fact each, each citing where it comes from." : "Open questions that let the witness tell it, and the foundation for each exhibit they can identify."}</p>
      ${o.topics.length ? o.topics.map(t => `<section class="eo-topic${t.impeachment ? " eo-impeach" : ""}">
        <h4>${eoEsc(t.topic)}${t.source ? ` <small>${eoEsc(t.source)}</small>` : ""}</h4>
        <ol>${t.questions.map(x => `<li class="${x.done ? "eo-done" : ""}">
          <label><input type="checkbox" data-q="${eoEsc(x.id)}" ${x.done ? "checked" : ""}> <span>${eoEsc(x.text)}</span></label>
          ${x.source && x.source !== t.source ? `<small class="eo-src">${eoEsc(x.source)}</small>` : ""}
          <button type="button" class="eo-x" data-remove="${eoEsc(x.id)}" title="Remove this question" aria-label="Remove this question">×</button>
          ${x.note ? `<div class="eo-note">${eoEsc(x.note)}</div>` : ""}
        </li>`).join("")}</ol></section>`).join("") : `<p class="field-hint">Nothing in the record mentions this person yet. Add questions below, or add chronology entries and exhibits that name them.</p>`}
      <div class="eo-add">
        <input class="field-input eo-add-topic" placeholder="Topic (optional)" aria-label="Topic">
        <input class="field-input eo-add-text" placeholder="Add a question" aria-label="Question">
        <button type="button" class="btn eo-add-btn">Add</button>
      </div>
      <details class="eo-helps" ${helps.length ? "open" : ""}><summary>Elements this witness helps prove (${helps.length})</summary>
        ${helps.length ? `<ul>${helps.map(e => `<li>${eoEsc(e.claim ? `${e.claim}: ` : "")}${eoEsc(e.element)}</li>`).join("")}</ul>` : `<p class="field-hint">None connected on the case board yet.</p>`}
      </details>`;
    wrap.querySelector(".eo-person").addEventListener("change", e => { current = e.target.value; draw(); });
    wrap.querySelectorAll("[data-kind]").forEach(b => b.addEventListener("click", () => { setExamKind(current, b.dataset.kind); draw(); }));
    wrap.querySelectorAll("[data-q]").forEach(c => c.addEventListener("change", () => { checkExamQuestion(current, c.dataset.q, c.checked); draw(); }));
    wrap.querySelectorAll("[data-remove]").forEach(b => b.addEventListener("click", () => { removeExamQuestion(current, b.dataset.remove); draw(); }));
    const add = () => {
      const text = wrap.querySelector(".eo-add-text").value;
      const r = addExamQuestion(current, { topic: wrap.querySelector(".eo-add-topic").value, text });
      if (r.error) return notify(r.error, "error");
      draw();
    };
    wrap.querySelector(".eo-add-btn").addEventListener("click", add);
    wrap.querySelector(".eo-add-text").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  };

  openDialog({
    title: "Examination outlines",
    content: wrap,
    actions: [
      { label: "Close", value: "cancel" },
      ...(list.length ? [{ label: "Print", value: "print", variant: "primary" }] : [])
    ]
  }).then(v => { if (v === "print") printExamOutline(current); });
  draw();
};
