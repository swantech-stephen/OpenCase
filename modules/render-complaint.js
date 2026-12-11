// Function Module: complaintCardHtml
/**
 * The complaint's card in the document list: its pages, and an Ingest button that builds the case from it (facts
 * for the chronology, counts, and the caption's case details). Upload the complaint as evidence, then change its
 * category to Complaint.
 */
window.complaintCardHtml = function complaintCardHtml() {
  const doc = CaseDocs.complaint(caseData);
  if (!doc || !Array.isArray(doc.pages) || doc.pages.length === 0) return "";

  const pagesHtml = doc.pages.map((page, pIdx) => {
    const label = page.pageLabel || `Complaint, Pg ${pIdx + 1}`;
    return `
      <div class="page-card" data-ref-page="${pIdx}">
        <div class="page-card-head">
          <strong>${icon("file")} ${esc(label)}</strong>
          <span class="row-actions">${pageViewButton("complaint", 0, pIdx, label)}</span>
        </div>
        ${page.sourceFile ? `<small class="page-source">${esc(page.sourceFile)}</small>` : ""}
        ${pagePreviewHtml("complaint", 0, pIdx, page, label)}
      </div>`;
  }).join("");

  const sectionId = "complaint";
  const open = collapseIsOpen(sectionId, true);
  const n = doc.pages.length;
  return `
    <div class="exhibit-card" data-ref-kind="complaint" data-ref-index="0">
      <div class="exhibit-card-head">
        ${collapseButtonHtml(sectionId, open, `<span class="exhibit-badge">Complaint</span>`)}
        <span class="muted">${n} page${n === 1 ? "" : "s"}</span>
      </div>
      ${documentTagsRowHtml("complaint", 0, doc)}
      <div ${collapseBodyAttrs(sectionId, open)}>
      <div class="exhibit-toolbar">
        <button type="button" class="btn-action btn-primary" onclick="ingestComplaint()" title="Add the complaint's facts to the chronology, its counts, and the case details from its caption. You review everything first.">${icon("refresh")} Ingest</button>
        ${originalDownloadButtons(doc)}
        ${ocrButtonHtml("complaint", 0, doc)}
        <button type="button" class="btn-action btn-danger" onclick="confirmRemoveComplaint()" title="Delete the complaint">${icon("trash")} Delete</button>
      </div>
      ${doc.ingestedAt ? `<p class="exhibit-note">Last ingested ${esc(new Date(doc.ingestedAt).toLocaleString())}</p>` : ""}
      <div class="pages-container">${pagesHtml}</div>
      </div>
    </div>`;
};

window.confirmRemoveComplaint = async function confirmRemoveComplaint() {
  const doc = CaseDocs.complaint(caseData);
  if (!doc) return;
  const ok = await confirmDialog({
    title: "Delete the complaint?",
    message: "Its pages are removed from this case. Facts and counts already added from it stay.",
    confirmLabel: "Delete complaint",
    danger: true
  });
  if (!ok) return;
  checkpointCase("deleting the complaint");
  CaseDocs.remove(caseData, doc);
  renderAll();
};
