// Function Module: renderExhibits
// Exhibits are drawn in the combined document list (render-document-list.js, issue #82): this file builds the
// exhibit cards and the Bates / metadata bars above the list.
window.renderExhibits = function renderExhibits() {
  renderDocumentList();
}

/** Bates and missing-metadata bars for the exhibits. Also brings each exhibit's Bates range up to date. */
window.exhibitListBarsHtml = function exhibitListBarsHtml() {
  if (!CaseDocs.exhibits(caseData) || CaseDocs.exhibits(caseData).length === 0) return "";

  if (window.BatesNumbering) {
    window.BatesNumbering.updateCaseBates(caseData);
  }

  const batesCalculation = window.BatesNumbering ? window.BatesNumbering.calculateExhibitBates(caseData) : null;
  const batesBar = batesCalculation ? `
    <div class="bates-toolbar-bar" data-court>
      <small class="muted">Bates: <strong>${esc(batesCalculation.exhibits[0]?.batesStart || "")}${batesCalculation.totalPages > 1 ? ` – ${esc(batesCalculation.exhibits[batesCalculation.exhibits.length - 1]?.batesEnd || "")}` : ""}</strong> (${batesCalculation.totalPages} pp)</small>
      <button type="button" class="btn-action" onclick="openBatesSettings()" title="Configure Bates numbering prefix and sequence">${icon("tag")} Configure Bates</button>
    </div>
  ` : "";

  const missingMetadata = CaseDocs.exhibits(caseData).filter(exhibitNeedsMetadata).length;
  const metadataNotice = missingMetadata ? `
    <div class="meta-notice">
      <span>${missingMetadata} exhibit${missingMetadata === 1 ? " has" : "s have"} an original file but no metadata yet.</span>
      <button type="button" class="btn-action" onclick="readExhibitMetadata()">${icon("info")} Read metadata</button>
    </div>` : "";

  return batesBar + metadataNotice;
}

/** One exhibit's card (or its edit form). */
window.exhibitCardHtml = function exhibitCardHtml(ex, exIdx) {
    const isEditing = editingState?.category === 'exhibits' && editingState?.index === exIdx;
    const isFirstEx = exIdx === 0;
    const isLastEx = exIdx === CaseDocs.exhibits(caseData).length - 1;
    const pageCount = (ex.pages || []).length;

    if (isEditing) {
      return `
        <div class="exhibit-card is-editing">
          <strong>Editing ${esc(MatterType.docLabel(caseData, ex.id))}</strong>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-ex-userDesc">Description</label>
            <textarea id="edit-ex-userDesc" class="field-input" rows="2">${esc(ex.userDescription)}</textarea>
          </div>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-ex-attdesc">Attorney notes</label>
            <textarea id="edit-ex-attdesc" class="field-input" rows="2">${esc(ex.attorneyDescription)}</textarea>
          </div>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-ex-desc">AI summary</label>
            <textarea id="edit-ex-desc" class="field-input" rows="2">${esc(ex.description)}</textarea>
          </div>
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveInlineEdit('exhibits', ${exIdx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    // In a large case the pages are drawn when the card nears the screen (lazy-pages.js, issue #179)
    const pagesHtml = lazyPagesActive()
      ? ""
      : exhibitPagesHtml(ex, exIdx);

    const sectionId = "exhibit:" + ex.id;
    const open = collapseIsOpen(sectionId, true);
    return `
      <div class="exhibit-card" data-ref-kind="exhibit" data-ref-index="${exIdx}">
        <div class="exhibit-card-head">
          ${collapseButtonHtml(sectionId, open, `<span class="exhibit-badge">${esc(MatterType.docLabel(caseData, ex.id))}</span>${TrialExhibits.labelOf(caseData, ex) ? ` <span class="exhibit-badge trial-badge" title="Trial exhibit">Trial ${esc(TrialExhibits.labelOf(caseData, ex))}</span>` : ""}`)}
          ${ex.batesStart ? `<span class="badge badge-bates" title="Bates Range" style="font-size: 0.75rem; font-family: monospace; color: var(--text-muted, #475569);">${esc(ex.batesStart)}${ex.batesStart !== ex.batesEnd ? ` – ${esc(ex.batesEnd)}` : ""}</span>` : ""}
          <span class="muted">${pageCount} page${pageCount === 1 ? "" : "s"}</span>
        </div>
        ${documentTagsRowHtml("exhibit", exIdx, ex)}
        ${duplicateNoteHtml("exhibit", exIdx)}
        ${emailLinksHtml(ex)}
        ${webCaptureHtml(exIdx, ex)}
        ${pageWatchExhibitHtml(ex)}
        ${docKindHintHtml(ex, exIdx)}
        <div ${collapseBodyAttrs(sectionId, open)}>
        <div class="exhibit-toolbar">
          <button type="button" class="btn-action btn-icon" onclick="moveExhibitGroup(${exIdx}, -1)" ${isFirstEx ? "disabled" : ""} title="Move exhibit up" aria-label="Move exhibit up">${icon("up")}<span class="visually-hidden">Up</span></button>
          <button type="button" class="btn-action btn-icon" onclick="moveExhibitGroup(${exIdx}, 1)" ${isLastEx ? "disabled" : ""} title="Move exhibit down" aria-label="Move exhibit down">${icon("down")}<span class="visually-hidden">Down</span></button>
          <button type="button" class="btn-action btn-icon" onclick="triggerAddPageToExhibit(${exIdx})" title="Add a page to this exhibit" aria-label="Add a page">${icon("plus")}<span class="visually-hidden">Page</span></button>
          ${originalDownloadButtons(ex)}
          ${originalsOf(ex).length ? "" : `<button type="button" class="btn-action" onclick="attachOriginal(${exIdx})" title="This exhibit was uploaded before originals were kept: attach the original file so it can be produced as uploaded">${icon("upload")} Attach original</button>`}
          ${originalsOf(ex).length ? `<button type="button" class="btn-action" onclick="readExhibitMetadata(${exIdx})" title="Read the dates, device, author and other details stored inside the original file">${icon("info")} Read metadata</button>` : ""}
          ${ocrButtonHtml("exhibit", exIdx, ex)}
          <button type="button" class="btn-action btn-icon" data-requires-ai onclick="reanalyzeExhibit(${exIdx})" title="${ex.relevance ? "Run the AI analysis again" : "Have the AI describe this exhibit and its relevance"}" aria-label="${ex.relevance ? "Re-analyze" : "Analyze"}">${icon("refresh")}<span class="visually-hidden">${ex.relevance ? "Re-analyze" : "Analyze"}</span></button>
          ${commentButtonHtml("exhibits", exIdx, ex.id)}
          <span class="exhibit-toolbar-spacer"></span>
          <button type="button" class="btn-action btn-icon" onclick="editItem('exhibits', ${exIdx})" title="Edit description and notes" aria-label="Edit">${icon("edit")}<span class="visually-hidden">Edit</span></button>
          <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveExhibit(${exIdx})" title="Delete this exhibit" aria-label="Delete">${icon("trash")}<span class="visually-hidden">Delete</span></button>
        </div>

        ${ex.userDescription
          ? `<p class="exhibit-note"><strong>Description:</strong> ${esc(ex.userDescription)}</p>`
          : `<p class="exhibit-note is-empty">No description yet.</p>`}
        ${ex.attorneyDescription
          ? `<p class="exhibit-note"><strong>Attorney notes:</strong> ${esc(ex.attorneyDescription)}</p>`
          : ""}
        ${ex.description ? `<p class="exhibit-note"><strong>AI summary:</strong> ${esc(ex.description)}</p>` : ""}
        ${exhibitMetadataPanel(ex)}
        ${exhibitNotesHtml(ex)}
        <div class="pages-container"${lazyPagesActive() ? ` ${lazyPagesAttrs("exhibit", exIdx, pageCount)}` : ""}>
          ${pagesHtml}
        </div>
        </div>
      </div>
    `;
}

/** The page cards inside one exhibit's card. */
window.exhibitPagesHtml = function exhibitPagesHtml(ex, exIdx) {
  return (ex.pages || []).map((page, pIdx) => {
      const isFirstPg = pIdx === 0;
      const isLastPg = pIdx === ex.pages.length - 1;
      const label = MatterType.docLabel(caseData, page.pageLabel || `Pg ${pIdx + 1}`);

      return `
        <div class="page-card" data-ref-page="${pIdx}">
          <div class="page-card-head">
            <strong>${icon("file")} ${esc(label)}</strong>
            ${page.batesNumber ? `<span class="badge badge-bates" style="font-size: 0.75rem; font-family: monospace; padding: 1px 5px;">${esc(page.batesNumber)}</span>` : ""}
            ${annotationBadge(page)}
          </div>
          ${page.sourceFile ? `<small class="page-source">${esc(page.sourceFile)}</small>` : ""}
          <span class="row-actions">
              ${pageViewButton("exhibit", exIdx, pIdx, label)}
              <button type="button" class="btn-action btn-icon" onclick="movePage(${exIdx}, ${pIdx}, -1)" ${isFirstPg ? "disabled" : ""} title="Move page up">${icon("up", `Move ${label} up`)}</button>
              <button type="button" class="btn-action btn-icon" onclick="movePage(${exIdx}, ${pIdx}, 1)" ${isLastPg ? "disabled" : ""} title="Move page down">${icon("down", `Move ${label} down`)}</button>
              <button type="button" class="btn-action btn-icon" onclick="movePageToAnotherExhibit(${exIdx}, ${pIdx})" title="Move page to another exhibit">${icon("move", `Move ${label} to another exhibit`)}</button>
              <button type="button" class="btn-action btn-icon btn-danger" onclick="removePage(${exIdx}, ${pIdx})" title="Delete page">${icon("trash", `Delete ${label}`)}</button>
            </span>
          ${pagePreviewHtml("exhibit", exIdx, pIdx, page, label)}
        </div>
      `;
  }).join("");
};
