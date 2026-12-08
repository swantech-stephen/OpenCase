// Function Module: renderDiscoveryDocs

// Discovery documents are drawn in the combined document list (render-document-list.js, issue #82); this file
// builds their cards and the missing-metadata bar.
window.renderDiscoveryDocs = function renderDiscoveryDocs() {
  renderDocumentList();
};

/** Missing-metadata bar for the discovery documents. */
window.discoveryListBarsHtml = function discoveryListBarsHtml() {
  const discoveryDocs = caseData.discoveryFiles || [];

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
    const discoveryDocs = caseData.discoveryFiles || [];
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
        <div ${collapseBodyAttrs(sectionId, open)}>
        <div class="exhibit-toolbar">
          <button type="button" class="btn-action" onclick="ingestDiscoveryDoc(${docIdx})" title="Read this document and add its interrogatories, requests for production and requests for admission to the case, for you to review">${icon("ingest")} Ingest</button>
          <button type="button" class="btn-action" onclick="moveDiscoveryDocGroup(${docIdx}, -1)" ${isFirstDoc ? "disabled" : ""} title="Move document up">${icon("up")} Up</button>
          <button type="button" class="btn-action" onclick="moveDiscoveryDocGroup(${docIdx}, 1)" ${isLastDoc ? "disabled" : ""} title="Move document down">${icon("down")} Down</button>
          <button type="button" class="btn-action" onclick="triggerAddPageToDiscoveryDoc(${docIdx})" title="Add a page to this discovery document">${icon("plus")} Page</button>
          <button type="button" class="btn-action" onclick="promoteDiscoveryToExhibit(${docIdx})" title="Convert/Copy this discovery document into a trial exhibit">${icon("move")} Promote to Exhibit</button>
          ${typeof originalDownloadButtons === "function" ? originalDownloadButtons(doc) : ""}
          <button type="button" class="btn-action" onclick="changeDocumentCategory('discovery', ${docIdx})" title="Move this document to evidence, the answer or discovery">${icon("tag")} Category</button>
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

window.moveDiscoveryDocGroup = function moveDiscoveryDocGroup(docIdx, direction) {
  const targetIdx = docIdx + direction;
  if (targetIdx < 0 || targetIdx >= caseData.discoveryFiles.length) return;

  const temp = caseData.discoveryFiles[docIdx];
  caseData.discoveryFiles[docIdx] = caseData.discoveryFiles[targetIdx];
  caseData.discoveryFiles[targetIdx] = temp;

  if (typeof markUnsynced === 'function') markUnsynced();
  if (typeof saveState === 'function') saveState();
  window.renderDiscoveryDocs();
};

window.moveDiscoveryPage = function moveDiscoveryPage(docIdx, pageIdx, direction) {
  const pages = caseData.discoveryFiles[docIdx]?.pages;
  if (!pages) return;

  const targetIdx = pageIdx + direction;
  if (targetIdx < 0 || targetIdx >= pages.length) return;

  const temp = pages[pageIdx];
  pages[pageIdx] = pages[targetIdx];
  pages[targetIdx] = temp;

  if (typeof markUnsynced === 'function') markUnsynced();
  if (typeof saveState === 'function') saveState();
  window.renderDiscoveryDocs();
};

window.removeDiscoveryPage = function removeDiscoveryPage(docIdx, pageIdx) {
  const pages = caseData.discoveryFiles[docIdx]?.pages;
  if (!pages) return;

  pages.splice(pageIdx, 1);
  if (pages.length === 0) {
    caseData.discoveryFiles.splice(docIdx, 1);
  }

  if (typeof markUnsynced === 'function') markUnsynced();
  if (typeof saveState === 'function') saveState();
  window.renderDiscoveryDocs();
};

window.confirmRemoveDiscoveryDoc = function confirmRemoveDiscoveryDoc(docIdx) {
  if (confirm("Are you sure you want to delete this discovery document?")) {
    caseData.discoveryFiles.splice(docIdx, 1);
    if (typeof markUnsynced === 'function') markUnsynced();
    if (typeof saveState === 'function') saveState();
    window.renderDiscoveryDocs();
  }
};

window.promoteDiscoveryToExhibit = function promoteDiscoveryToExhibit(docIdx) {
  const doc = caseData.discoveryFiles[docIdx];
  if (!doc) return;

  if (!caseData.exhibits) caseData.exhibits = [];
  
  const exhibitNumber = caseData.exhibits.length + 1;
  const newExhibit = {
    ...JSON.parse(JSON.stringify(doc)),
    id: `Exhibit ${exhibitNumber}`,
    promotedFromDiscovery: true
  };

  caseData.exhibits.push(newExhibit);

  if (typeof notify === 'function') notify(`Added to exhibits as Exhibit ${exhibitNumber}`, "success");
  if (typeof markUnsynced === 'function') markUnsynced();
  if (typeof saveState === 'function') saveState();
  
  if (typeof window.renderExhibits === 'function') window.renderExhibits();
};