// Function Module: renderDrafts
window.renderDrafts = function renderDrafts() {
  const list = document.getElementById("draftsList");
  if (!list) return;

  const drafts = caseData.drafts || [];
  if (drafts.length === 0) {
    list.innerHTML = `<li class="muted">No documents yet. Use <strong>New document</strong> to create one from the case details.</li>`;
    return;
  }

  // Ids go in data attributes (not inline JS), since imported case files could contain anything
  const changedCount = d => FactUsage.changed(caseData, d).length;
  list.innerHTML = drafts.map(d => { const fc = changedCount(d); return `
    <li class="draft-row">
      <div>
        <div class="draft-title">${icon("file")} ${esc(d.title)}</div>
        <div class="draft-meta">Last edited ${esc(formatDateTime(d.updatedAt))}${d.filed ? ` · <span class="draft-filed">Filed${d.filed.at ? ` ${esc(d.filed.at)}` : ""}</span>` : ""}${fc ? ` · <button type="button" class="link-btn draft-facts-changed" data-fact-changes="${esc(d.id)}">${fc} fact${fc === 1 ? "" : "s"} changed since</button>` : ""}</div>
      </div>
      <span class="row-actions">
        <button type="button" class="btn" data-open-draft="${esc(d.id)}">Open</button>
        ${ProposedOrder.isMotion(d) && !ProposedOrder.orderFor(caseData, d) ? `<button type="button" class="btn" data-proposed-order="${esc(d.id)}" title="Draft the order the judge would sign if the motion is granted">Proposed order</button>` : ""}
        <button type="button" class="btn" data-judge-review="${esc(d.id)}" title="How a skeptical judge might read it, and what the other side may argue back">Judge's read</button>
        <button type="button" class="btn" data-library-save="${esc(d.id)}" title="Keep a copy in your own library to start from in later cases">Save to my library</button>
        <button type="button" class="btn btn-icon btn-danger" data-delete-draft="${esc(d.id)}" title="Delete">${icon("trash", `Delete ${d.title}`)}</button>
      </span>
    </li>
  `; }).join("");
}
