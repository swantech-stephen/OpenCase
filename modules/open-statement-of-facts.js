// Statement of Facts (#607): the Write menu item. Makes a new draft from the chronology's sourced facts.

/** Make the draft; returns { id, used, left } */
window.makeStatementOfFacts = function makeStatementOfFacts({ open = true } = {}) {
  const b = StatementOfFacts.build(caseData);
  const html = StatementOfFacts.html(caseData);
  let id;
  if (open) { createDraft("brief", "Statement of Facts", html); id = activeDraftId; }
  else {
    // Without opening the editor (the agent's tool): the same draft createDraft would make
    if (!Array.isArray(caseData.drafts)) caseData.drafts = [];
    id = newDraftId();
    const now = new Date().toISOString();
    const n = caseData.drafts.filter(d => d.title === "Statement of Facts" || d.title.startsWith("Statement of Facts (")).length;
    caseData.drafts.unshift({ id, type: "brief", title: n ? `Statement of Facts (${n + 1})` : "Statement of Facts", html, createdAt: now, updatedAt: now });
    saveCaseState();
  }
  return { id, used: b.used.length, left: b.left.length };
};

window.openStatementOfFacts = function openStatementOfFacts() {
  if (!(caseData.timeline || []).length) return notify("Add facts to the chronology first.", "info");
  const r = makeStatementOfFacts();
  notify(`Statement of Facts: ${r.used} fact${r.used === 1 ? "" : "s"} with a source${r.left ? `; ${r.left} left out (listed at the end)` : ""}. Use Check record cites before filing.`, r.used ? "success" : "info");
  return r;
};
