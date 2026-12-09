// Function Module: renderDiscoveryDocs

// Discovery documents are drawn in the combined document list (render-document-list.js, issue #82); this file
// builds their cards and the missing-metadata bar.
window.renderDiscoveryDocs = function renderDiscoveryDocs() {
  renderDocumentList();
};

/** Missing-metadata bar for the discovery documents. */
window.discoveryListBarsHtml = function discoveryListBarsHtml() {
  const discoveryDocs = CaseDocs.discovery(caseData);

  const missingMetadata = discoveryDocs.filter(typeof exhibitNeedsMetadata === "function" ? exhibitNeedsMetadata : () => false).length;
  const metadataNotice = missingMetadata ? `
    <div class="meta-notice">
      <span>${missingMetadata} document${missingMetadata === 1 ? " has" : "s have"} an original file but no metadata yet.</span>
      <button type="button" class="btn-action" onclick="readDiscoveryDocMetadata()">${icon("info")} Read metadata</button>
    </div>` : "";

  return metadataNotice;
};

/** One discovery document's card (or its edit form). */
window.discoveryCardHtml = function discoveryCardHtml(doc, docIdx) {
    const discoveryDocs = CaseDocs.discovery(caseData);
    const isEditing = editingState?.category === 'discoveryFiles' && editingState?.index === docIdx;
    const isFirstDoc = docIdx === 0;
    const isLastDoc = docIdx === discoveryDocs.length - 1;
    const pages = doc.pages || [];
    const pageCount = pages.length;
    
    // Tag dynamically as Discovery 1, Discovery 2, etc.
    const docLabel = doc.id || `Discovery ${docIdx + 1}`;

    if (isEditing) {
      return `
        <div class="exhibit-card is-editing">
          <strong>Editing ${esc(docLabel)}</strong>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-disc-userDesc">Description</label>
            <textarea id="edit-disc-userDesc" class="field-input" rows="2">${esc(doc.userDescription || "")}</textarea>
          </div>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-disc-attdesc">Attorney notes</label>
            <textarea id="edit-disc-attdesc" class="field-input" rows="2">${esc(doc.attorneyDescription || "")}</textarea>
          </div>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-disc-desc">AI summary</label>
            <textarea id="edit-disc-desc" class="field-input" rows="2">${esc(doc.description || "")}</textarea>
          </div>
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveInlineEdit('discoveryFiles', ${docIdx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    // Set by ingestDiscoveryDoc once requests from this document are in the case
    const ingested = Number(doc.ingestedItems) || 0;
    const ingestedNote = doc.ingestedAt && ingested
      ? `<span class="muted" title="Ingested ${esc(formatDateTime(doc.ingestedAt))}">${ingested} ${ingested === 1 ? "request" : "requests"} ingested</span>`
      : "";

    // Render individual pages inside this discovery document group
    const pagesHtml = pages.map((page, pIdx) => {
      const isFirstPg = pIdx === 0;
      const isLastPg = pIdx === pages.length - 1;
      const label = page.pageLabel || `Pg ${pIdx + 1}`;

      return `
        <div class="page-card" data-ref-page="${pIdx}">
          <div class="page-card-head">
            <strong>${icon("file")} ${esc(label)}</strong>
            <span class="row-actions">
              ${pageViewButton("discovery", docIdx, pIdx, label)}
              <button type="button" class="btn-action btn-icon" onclick="moveDiscoveryPage(${docIdx}, ${pIdx}, -1)" ${isFirstPg ? "disabled" : ""} title="Move page up">${icon("up", `Move ${label} up`)}</button>
              <button type="button" class="btn-action btn-icon" onclick="moveDiscoveryPage(${docIdx}, ${pIdx}, 1)" ${isLastPg ? "disabled" : ""} title="Move page down">${icon("down", `Move ${label} down`)}</button>
              <button type="button" class="btn-action btn-icon btn-danger" onclick="removeDiscoveryPage(${docIdx}, ${pIdx})" title="Delete page">${icon("trash", `Delete ${label}`)}</button>
            </span>
          </div>
          ${page.sourceFile ? `<small class="page-source">${esc(page.sourceFile)}</small>` : ""}
          ${pagePreviewHtml("discovery", docIdx, pIdx, page, label)}
        </div>
      `;
    }).join("");

    // Collapsible like an exhibit (issue #76); the choice is saved per case with the other sections
    const sectionId = "discovery:" + docLabel;
    const open = collapseIsOpen(sectionId, true);
    return `
      <div class="exhibit-card" data-ref-kind="discovery" data-ref-index="${docIdx}">
        <div class="exhibit-card-head">
          ${collapseButtonHtml(sectionId, open, `<span class="exhibit-badge">${esc(docLabel)}</span>`)}
          <span class="muted">${pageCount} page${pageCount === 1 ? "" : "s"}</span>
          ${ingestedNote}
        </div>
        ${documentTagsRowHtml("discovery", docIdx, doc)}
        ${duplicateNoteHtml("discovery", docIdx)}
        <div ${collapseBodyAttrs(sectionId, open)}>
        <div class="exhibit-toolbar">
          <button type="button" class="btn-action" onclick="ingestDiscoveryDoc(${docIdx})" title="Read this document and add its interrogatories, requests for production and requests for admission to the case, for you to review">${icon("ingest")} Ingest</button>
          ${ocrButtonHtml("discovery", docIdx, doc)}
          <button type="button" class="btn-action" onclick="moveDiscoveryDocGroup(${docIdx}, -1)" ${isFirstDoc ? "disabled" : ""} title="Move document up">${icon("up")} Up</button>
          <button type="button" class="btn-action" onclick="moveDiscoveryDocGroup(${docIdx}, 1)" ${isLastDoc ? "disabled" : ""} title="Move document down">${icon("down")} Down</button>
          <button type="button" class="btn-action" onclick="triggerAddPageToDiscoveryDoc(${docIdx})" title="Add a page to this discovery document">${icon("plus")} Page</button>
          <button type="button" class="btn-action" onclick="promoteDiscoveryToExhibit(${docIdx})" title="Convert/Copy this discovery document into a trial exhibit">${icon("move")} Promote to Exhibit</button>
          ${typeof originalDownloadButtons === "function" ? originalDownloadButtons(doc) : ""}
          <button type="button" class="btn-action" onclick="editItem('discoveryFiles', ${docIdx})" title="Edit description and notes">${icon("edit")} Edit</button>
          <button type="button" class="btn-action btn-danger" onclick="confirmRemoveDiscoveryDoc(${docIdx})" title="Delete this discovery document">${icon("trash")} Delete</button>
        </div>

        ${doc.userDescription
          ? `<p class="exhibit-note"><strong>Description:</strong> ${esc(doc.userDescription)}</p>`
          : `<p class="exhibit-note is-empty">No description yet.</p>`}
        ${doc.attorneyDescription
          ? `<p class="exhibit-note"><strong>Attorney notes:</strong> ${esc(doc.attorneyDescription)}</p>`
          : ""}
        ${doc.description ? `<p class="exhibit-note"><strong>AI summary:</strong> ${esc(doc.description)}</p>` : ""}
        ${typeof exhibitMetadataPanel === "function" ? exhibitMetadataPanel(doc) : ""}
        <div class="pages-container">
          ${pagesHtml}
        </div>
        </div>
      </div>
    `;
};

// --- Action Helpers ---
// Discovery documents are tagged documents (case-documents.js); index docIdx counts discovery documents only.

window.moveDiscoveryDocGroup = function moveDiscoveryDocGroup(docIdx, direction) {
  if (!CaseDocs.move(caseData, "discovery", docIdx, direction)) return;
  renderAll();
};

window.moveDiscoveryPage = function moveDiscoveryPage(docIdx, pageIdx, direction) {
  const doc = CaseDocs.discovery(caseData)[docIdx];
  const pages = doc?.pages;
  if (!pages) return;

  const targetIdx = pageIdx + direction;
  if (targetIdx < 0 || targetIdx >= pages.length) return;

  const temp = pages[pageIdx];
  pages[pageIdx] = pages[targetIdx];
  pages[targetIdx] = temp;

  reindexExhibits(); // page labels follow the new order
  renderAll();
};

window.removeDiscoveryPage = async function removeDiscoveryPage(docIdx, pageIdx) {
  const doc = CaseDocs.discovery(caseData)[docIdx];
  if (!doc?.pages?.[pageIdx]) return;
  const isLastPage = doc.pages.length === 1;
  const confirmed = await confirmDialog({
    title: `Delete page ${pageIdx + 1} of ${doc.id}?`,
    message: isLastPage ? `This is the only page, so ${doc.id} will be removed.` : "",
    confirmLabel: "Delete page",
    danger: true
  });
  if (!confirmed) return;

  doc.pages.splice(pageIdx, 1);
  if (doc.pages.length === 0) CaseDocs.remove(caseData, doc);
  else reindexExhibits();
  renderAll();
};

window.confirmRemoveDiscoveryDoc = async function confirmRemoveDiscoveryDoc(docIdx) {
  const doc = CaseDocs.discovery(caseData)[docIdx];
  if (!doc) return;
  const confirmed = await confirmDialog({
    title: `Delete ${doc.id}?`,
    message: `This removes ${doc.id} and its ${(doc.pages || []).length} page(s) from the case.`,
    confirmLabel: "Delete document",
    danger: true
  });
  if (!confirmed) return;
  CaseDocs.remove(caseData, doc);
  if (editingState?.category === "discoveryFiles") editingState = null;
  renderAll();
};

/** Copies a discovery document into the evidence as a new exhibit; the discovery document stays. */
window.promoteDiscoveryToExhibit = function promoteDiscoveryToExhibit(docIdx) {
  const doc = CaseDocs.discovery(caseData)[docIdx];
  if (!doc) return;

  const copy = JSON.parse(JSON.stringify(doc));
  delete copy.ingestedAt;
  delete copy.ingestedItems;
  copy.promotedFromDiscovery = true;
  const exhibit = CaseDocs.add(caseData, copy, "exhibit");

  notify(`Added to exhibits as ${exhibit.id}`, "success");
  renderAll();
};
