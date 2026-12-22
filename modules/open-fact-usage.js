// Function Module: Where a fact is used (#634). "Used in" on each chronology fact, the facts a draft repeats that
// changed since it was written (with the updated sentence to accept), and a check before printing.

/** The "Used in" badge for a chronology fact ("" when no draft repeats it) */
// `uses` is FactUsage.index(caseData), looked up once by a list that draws many facts: asking for it per fact
// re-checks every fact each time, which took seconds on a case with 1,500 of them.
window.factUsedBadge = function factUsedBadge(idx, t, uses) {
  if (!t || typeof t !== "object" || !(caseData.drafts || []).length) return "";
  const n = uses ? new Set((uses.get(t.fid) || []).map(u => u.draftId)).size : FactUsage.draftsFor(caseData, t).length;
  return n ? `<button type="button" class="badge badge-used" onclick="openFactUsage(${idx})" title="Drafts that repeat this fact">Used in ${n}</button>` : "";
};

window.openFactUsage = async function openFactUsage(idx) {
  const t = (caseData.timeline || [])[idx];
  if (!t) return;
  const list = FactUsage.draftsFor(caseData, t);
  const box = document.createElement("div");
  box.id = "factUsageBox";
  box.className = "fact-usage";
  box.innerHTML = `<p class="fact-usage-fact">${esc(FactUsage.core(t.event))}</p>
    ${list.length ? `<ul class="fact-usage-list">${list.map(d => `<li><div class="fact-usage-head"><strong>${esc(d.title)}</strong>
        <button type="button" class="btn btn-small" data-fu-open="${esc(d.draftId)}">Open</button></div>
        ${d.paragraphs.map(p => `<div class="fact-usage-para"><span>¶ ${p.paragraph}</span> ${esc(p.sentence)}</div>`).join("")}</li>`).join("")}</ul>
      <p class="field-hint">If you correct this fact, each of these drafts is marked so you can update it.</p>` : `<p class="field-hint">No draft repeats this fact yet.</p>`}`;
  box.addEventListener("click", ev => {
    const b = ev.target.closest("[data-fu-open]");
    if (!b) return;
    b.closest("dialog")?.close();
    openDraft(b.dataset.fuOpen);
  });
  await openDialog({ title: "Where this fact is used", content: box, actions: [{ label: "Close", value: "close" }] });
};

const fuChangeHtml = list => `<ul class="fact-changes">${list.map(c => `<li>
    ${c.after ? `<div><span class="fc-label">Was</span> ${esc(c.before.date ? `${c.before.date}: ` : "")}${esc(FactUsage.core(c.before.event))}</div>
    <div><span class="fc-label">Now</span> ${esc(c.after.date ? `${c.after.date}: ` : "")}${esc(FactUsage.core(c.after.event))}</div>` : `<div><span class="fc-label">Deleted</span> ${esc(FactUsage.core(c.before.event))}</div>`}
    <div class="fc-draft"><span class="fc-label">In the draft</span> ${esc(c.sentence)}</div>
    ${c.suggestion ? `<div class="fc-suggest"><span class="fc-label">Suggested</span> ${esc(c.suggestion)}</div>` : `<div class="fc-manual">Update this one by hand.</div>`}
  </li>`).join("")}</ul>`;

/** Updates a draft with the suggested sentences and takes a new snapshot; returns how many were applied */
window.applyFactChanges = function applyFactChanges(draftId) {
  const d = (caseData.drafts || []).find(x => x.id === draftId);
  if (!d) return 0;
  if (draftId === activeDraftId) flushActiveDraft();
  const out = FactUsage.applySuggestions(d.html, FactUsage.changed(caseData, d));
  d.html = out.html;
  d.updatedAt = new Date().toISOString();
  const paper = document.getElementById("pleadingPaper");
  if (draftId === activeDraftId && paper) paper.innerHTML = d.html;
  FactUsage.snapshot(caseData, d);
  saveCaseState();
  renderDrafts();
  return out.applied;
};

window.openFactChanges = async function openFactChanges(draftId) {
  const d = (caseData.drafts || []).find(x => x.id === draftId);
  if (!d) return;
  const list = FactUsage.changed(caseData, d);
  const box = document.createElement("div");
  box.id = "factChangesBox";
  box.innerHTML = list.length ? `<p>Facts this draft repeats were corrected in the chronology after it was written.</p>${fuChangeHtml(list)}` : `<p>No facts in this draft changed.</p>`;
  const v = await openDialog({ title: `Facts changed: ${d.title}`, content: box, actions: list.length ? [
    { label: "Update the sentences", value: "apply", variant: "primary" },
    { label: "Mark as checked", value: "checked" },
    { label: "Close", value: "close" }
  ] : [{ label: "Close", value: "close" }] });
  if (v === "apply") { const n = applyFactChanges(d.id); notify(`Updated ${n} sentence${n === 1 ? "" : "s"}${n < list.length ? `; ${list.length - n} need${list.length - n === 1 ? "s" : ""} updating by hand` : ""}.`, "success"); }
  if (v === "checked") { FactUsage.snapshot(caseData, d); saveCaseState(); renderDrafts(); }
};

/** Before printing a draft: lists facts it repeats that changed since it was written. Resolves true to go on. */
window.factChangesGate = async function factChangesGate() {
  const d = (caseData.drafts || []).find(x => x.id === activeDraftId);
  if (!d) return true;
  flushActiveDraft();
  const list = FactUsage.changed(caseData, d);
  if (!list.length) return true;
  const box = document.createElement("div");
  box.innerHTML = `<p>${list.length} fact${list.length === 1 ? "" : "s"} this draft repeats changed in the chronology after it was written.</p>${fuChangeHtml(list)}`;
  const v = await openDialog({ title: "Facts changed since this was written", content: box, actions: [
    { label: "Update the sentences", value: "apply", variant: "primary" },
    { label: "Continue anyway", value: "go" },
    { label: "Cancel", value: "cancel" }
  ] });
  if (v === "apply") { applyFactChanges(d.id); return true; }
  return v === "go";
};
