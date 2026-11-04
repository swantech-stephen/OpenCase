// Function Module: renderExhibits
window.renderExhibits = function renderExhibits() {
  const listEl = document.getElementById("exhibitList");
  if (!listEl) return;

  if (!caseData.exhibits || caseData.exhibits.length === 0) {
    listEl.innerHTML = `<p class="panel-hint" style="margin-top: 12px;">No exhibits yet.</p>`;
    return;
  }

  const missingMetadata = caseData.exhibits.filter(exhibitNeedsMetadata).length;
  const metadataNotice = missingMetadata ? `
    <div class="meta-notice">
      <span>${missingMetadata} exhibit${missingMetadata === 1 ? " has" : "s have"} an original file but no metadata yet.</span>
      <button type="button" class="btn-action" onclick="readExhibitMetadata()">${icon("info")} Read metadata</button>
    </div>` : "";

  listEl.innerHTML = metadataNotice + caseData.exhibits.map((ex, exIdx) => {
    const isEditing = editingState?.category === 'exhibits' && editingState?.index === exIdx;
    const isFirstEx = exIdx === 0;
    const isLastEx = exIdx === caseData.exhibits.length - 1;
    const pageCount = (ex.pages || []).length;

    if (isEditing) {
      return `
        <div class="exhibit-card is-editing">
          <strong>Editing ${esc(ex.id)}</strong>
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

    // Render individual pages inside this exhibit group
    const pagesHtml = (ex.pages || []).map((page, pIdx) => {
      const isFirstPg = pIdx === 0;
      const isLastPg = pIdx === ex.pages.length - 1;
      const label = page.pageLabel || `Pg ${pIdx + 1}`;
      const preview = page.textExtract || page.rawText || "";

      return `
        <div class="page-card">
          <div class="page-card-head">
            <strong>${icon("file")} ${esc(label)}</strong>
            <span class="row-actions">
              <button type="button" class="btn-action btn-icon" onclick="movePage(${exIdx}, ${pIdx}, -1)" ${isFirstPg ? "disabled" : ""} title="Move page up">${icon("up", `Move ${label} up`)}</button>
              <button type="button" class="btn-action btn-icon" onclick="movePage(${exIdx}, ${pIdx}, 1)" ${isLastPg ? "disabled" : ""} title="Move page down">${icon("down", `Move ${label} down`)}</button>
              <button type="button" class="btn-action btn-icon" onclick="movePageToAnotherExhibit(${exIdx}, ${pIdx})" title="Move page to another exhibit">${icon("move", `Move ${label} to another exhibit`)}</button>
              <button type="button" class="btn-action btn-icon btn-danger" onclick="removePage(${exIdx}, ${pIdx})" title="Delete page">${icon("trash", `Delete ${label}`)}</button>
            </span>
          </div>
          ${page.sourceFile ? `<small class="page-source">${esc(page.sourceFile)}</small>` : ""}
          ${page.imageBase64 ? `<img class="page-thumb" src="${esc(page.imageBase64)}" alt="${esc(label)}" />` : ""}
          ${!page.imageBase64 && preview ? `<p class="page-text">${esc(preview)}</p>` : ""}
        </div>
      `;
    }).join("");

    return `
      <div class="exhibit-card">
        <div class="exhibit-card-head">
          <span class="exhibit-badge">${esc(ex.id)}</span>
          <span class="muted">${pageCount} page${pageCount === 1 ? "" : "s"}</span>
        </div>
        <div class="exhibit-toolbar">
          <button type="button" class="btn-action" onclick="moveExhibitGroup(${exIdx}, -1)" ${isFirstEx ? "disabled" : ""} title="Move exhibit up">${icon("up")} Up</button>
          <button type="button" class="btn-action" onclick="moveExhibitGroup(${exIdx}, 1)" ${isLastEx ? "disabled" : ""} title="Move exhibit down">${icon("down")} Down</button>
          <button type="button" class="btn-action" onclick="triggerAddPageToExhibit(${exIdx})" title="Add a page to this exhibit">${icon("plus")} Page</button>
          ${originalDownloadButtons(ex)}
          ${originalsOf(ex).length ? `<button type="button" class="btn-action" onclick="readExhibitMetadata(${exIdx})" title="Read the dates, device, author and other details stored inside the original file">${icon("info")} Read metadata</button>` : ""}
          <button type="button" class="btn-action" data-requires-ai onclick="reanalyzeExhibit(${exIdx})" title="Run the AI analysis again">${icon("refresh")} Re-analyze</button>
          <button type="button" class="btn-action" onclick="editItem('exhibits', ${exIdx})" title="Edit description and notes">${icon("edit")} Edit</button>
          <button type="button" class="btn-action btn-danger" onclick="confirmRemoveExhibit(${exIdx})" title="Delete this exhibit">${icon("trash")} Delete</button>
        </div>

        ${ex.userDescription
          ? `<p class="exhibit-note"><strong>Description:</strong> ${esc(ex.userDescription)}</p>`
          : `<p class="exhibit-note is-empty">No description yet.</p>`}
        ${ex.attorneyDescription
          ? `<p class="exhibit-note"><strong>Attorney notes:</strong> ${esc(ex.attorneyDescription)}</p>`
          : ""}
        ${ex.description ? `<p class="exhibit-note"><strong>AI summary:</strong> ${esc(ex.description)}</p>` : ""}
        ${exhibitMetadataPanel(ex)}
        <div class="pages-container">
          ${pagesHtml}
        </div>
      </div>
    `;
  }).join("");
}
