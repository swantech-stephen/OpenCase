// "Exhibit foundations" (issue #346): for each exhibit, what the evidence rules ask for before it's admitted, the
// witness who can lay it, the questions to ask, how its words come in, and what's missing. ExhibitFoundation
// (exhibit-foundation.js) does the work; this is the window.

/** Saves the person's choices for an exhibit (the same function the agent tool calls) */
window.setExhibitFoundation = function setExhibitFoundation(label, fields) {
  const ex = CaseDocs.exhibits(caseData).find(e => e.id === label);
  if (!ex) throw new Error(`No exhibit called "${label}".`);
  ExhibitFoundation.set(ex, fields);
  saveCaseState();
  return ExhibitFoundation.build(caseData, ex);
};

/** A question sheet for the drafts: the foundation questions for the chosen exhibits */
window.draftFoundationQuestions = function draftFoundationQuestions(labels) {
  const list = CaseDocs.exhibits(caseData).filter(e => !labels || labels.includes(e.id));
  const blocks = list.map(ex => {
    const b = ExhibitFoundation.build(caseData, ex);
    return `<h3>${esc(ex.id)}${ex.userDescription ? ` — ${esc(ex.userDescription)}` : ""}</h3>
      <p><em>${esc(b.typeLabel)}. Witness: ${esc(b.witness ? b.witness.name : "[not chosen]")}. Authentication: ${esc(b.authRule)}.</em></p>
      <ol>${b.questions.map(q => `<li>${esc(q)}</li>`).join("")}</ol>
      ${b.hearsay.find(h => h.chosen) ? `<p>Its words come in as: ${esc(b.hearsay.find(h => h.chosen).label)}${b.hearsay.find(h => h.chosen).rule ? ` (${esc(b.hearsay.find(h => h.chosen).rule)})` : ""}.</p>` : ""}
      <p>Then: "I offer ${esc(ex.id)} into evidence."</p>`;
  }).join("");
  createDraft("foundation_questions", "Exhibit foundation questions", `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.5; color: #000; padding: 20px;"><h2>Exhibit foundation questions</h2><p>Working notes for laying the foundation of each exhibit. General information about what the evidence rules ask for; check your court's rules.</p>${blocks}</div>`);
};

window.openExhibitFoundations = function openExhibitFoundations(startLabel) {
  const exhibits = CaseDocs.exhibits(caseData);
  if (!exhibits.length) return notify(tr("Add evidence first: there are no exhibits yet."), "info");
  let current = exhibits.find(e => e.id === startLabel) || exhibits[0];
  const content = document.createElement("div");
  content.className = "exhibit-foundation";
  const draw = () => {
    const report = ExhibitFoundation.report(caseData);
    const b = ExhibitFoundation.build(caseData, current);
    const ex = current;
    content.innerHTML = `
      <p class="field-hint">${esc(tr("What the evidence rules ask for before an exhibit is admitted. General information, not legal advice; check your court's rules."))}${b.rulesNote ? ` ${esc(tr(b.rulesNote))}` : ""}</p>
      <div class="ef-layout">
        <ul class="ef-list" role="listbox" aria-label="${esc(tr("Exhibits"))}">
          ${report.map(r => `<li><button type="button" class="ef-item${r.label === ex.id ? " is-current" : ""}" data-ef-pick="${esc(r.label)}" aria-selected="${r.label === ex.id}">
            <span>${esc(r.label)}</span> <span class="ef-badge ${r.gaps.length ? "has-gaps" : "ok"}">${r.gaps.length ? `${r.gaps.length} ${esc(tr(r.gaps.length === 1 ? "to do" : "to do"))}` : "✓"}</span></button></li>`).join("")}
        </ul>
        <div class="ef-detail">
          <h3>${esc(ex.id)}${ex.userDescription ? ` <span class="ef-desc">${esc(ex.userDescription)}</span>` : ""}</h3>
          <div class="ef-row">
            <label>${esc(tr("Kind of exhibit"))} <select class="field-input" data-ef="type">${Object.entries(ExhibitFoundation.TYPES).map(([id, t]) => `<option value="${id}"${id === b.type ? " selected" : ""}>${esc(tr(t.label))}</option>`).join("")}</select></label>
            <label>${esc(tr("Witness who can lay it"))} <select class="field-input" data-ef="witness"><option value="">${esc(tr("(choose)"))}</option>${b.witnesses.map(p => `<option value="${esc(p.id)}"${b.witness && b.witness.id === p.id ? " selected" : ""}>${esc(p.name)} (${esc(tr(p.role))}${p.mentioned ? `, ${esc(tr("named in it"))}` : ""})</option>`).join("")}</select></label>
          </div>
          ${b.gaps.length ? `<ul class="ef-gaps">${b.gaps.map(g => `<li>${esc(tr(g))}</li>`).join("")}</ul>` : `<p class="ef-ok">${esc(tr("Nothing missing that the app can see."))}</p>`}
          ${b.admitted.length ? `<p class="ef-admitted">${esc(tr("Admitted as genuine:"))} ${b.admitted.map(a => `${esc(tr("fact"))} ${a.number}`).join(", ")}</p>` : ""}
          <h4>${esc(tr("Authentication"))} <span class="ef-rule">${esc(b.authRule)}</span></h4>
          <ul class="ef-steps">${b.steps.map(s => `<li><label><input type="checkbox" data-ef-step="${esc(s.id)}"${s.done ? " checked" : ""}> ${esc(tr(s.text))}</label>${s.rule ? ` <span class="ef-rule">${esc(s.rule)}</span>` : ""}${s.helps ? `<div class="field-hint">${esc(tr(s.helps))}</div>` : ""}</li>`).join("")}</ul>
          ${b.hearsay.length ? `<h4>${esc(tr("How its words come in"))} <span class="ef-rule">${esc(b.hearsayRule)}</span></h4>
          <div class="ef-hearsay">${b.hearsay.map(h => `<label><input type="radio" name="ef-hearsay" value="${esc(h.id)}"${h.chosen ? " checked" : ""}> ${esc(tr(h.label))}${h.rule ? ` <span class="ef-rule">${esc(h.rule)}</span>` : ""}${h.note ? `<span class="field-hint"> ${esc(tr(h.note))}</span>` : ""}</label>`).join("")}</div>` : ""}
          ${b.original ? `<h4>${esc(tr("Original or copy"))}</h4><p class="field-hint">${esc(b.original)}</p>` : ""}
          <h4>${esc(tr("Questions to ask the witness"))}</h4>
          <ol class="ef-questions">${b.questions.map(q => `<li>${esc(q)}</li>`).join("")}</ol>
          <label class="ef-notes">${esc(tr("Notes"))} <textarea class="field-input" rows="2" data-ef="notes">${esc(b.notes)}</textarea></label>
          <p class="ef-actions">
            <button type="button" class="btn" data-ef-draft>${esc(tr("Question sheet (all exhibits)"))}</button>
            <button type="button" class="btn" data-ef-decl>${esc(tr("Draft a declaration"))}</button>
          </p>
        </div>
      </div>`;
    content.querySelectorAll("[data-ef-pick]").forEach(btn => btn.onclick = () => { current = exhibits.find(e => e.id === btn.dataset.efPick) || current; draw(); });
    const save = fields => { setExhibitFoundation(ex.id, fields); draw(); };
    content.querySelector('[data-ef="type"]').onchange = e => save({ type: e.target.value });
    content.querySelector('[data-ef="witness"]').onchange = e => save({ witness: e.target.value });
    content.querySelector('[data-ef="notes"]').onchange = e => { setExhibitFoundation(ex.id, { notes: e.target.value }); };
    content.querySelectorAll("[data-ef-step]").forEach(cb => cb.onchange = () => save({ done: [...content.querySelectorAll("[data-ef-step]:checked")].map(c => c.dataset.efStep) }));
    content.querySelectorAll('input[name="ef-hearsay"]').forEach(r => r.onchange = () => save({ hearsay: r.value }));
    content.querySelector("[data-ef-draft]").onclick = () => { draftFoundationQuestions(); notify(tr("Added the question sheet to your drafts."), "success"); };
    content.querySelector("[data-ef-decl]").onclick = () => { custodyDeclaration(ex, Custody.suggestedKind(ex)); notify(tr("Added the declaration to your drafts."), "success"); };
  };
  draw();
  const shown = openDialog({ title: tr("Exhibit foundations"), content, actions: [{ label: tr("Close"), value: "close" }] });
  content.closest("dialog")?.classList.add("exhibit-foundation-dialog");
  return shown;
};
