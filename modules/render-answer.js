// Function Module: renderAnswer
// The answer is drawn in the combined document list (render-document-list.js, issue #82); this file builds its card.
window.renderAnswer = function renderAnswer() {
  renderDocumentList();
}

/** The answer's card (or its edit form); empty when there is no answer. */
window.answerCardHtml = function answerCardHtml() {
  const answer = caseData.answer;
  if (!answer || !Array.isArray(answer.pages) || answer.pages.length === 0) return "";

  if (editingState?.category === 'answer') {
    return `
      <div class="exhibit-card is-editing">
        <strong>Editing the answer</strong>
        <div class="field" style="margin-top: 8px;">
          <label class="field-label" for="edit-ans-userDesc">Description</label>
          <textarea id="edit-ans-userDesc" class="field-input" rows="2">${esc(answer.userDescription)}</textarea>
        </div>
        <div class="field" style="margin-top: 8px;">
          <label class="field-label" for="edit-ans-attdesc">Attorney notes</label>
          <textarea id="edit-ans-attdesc" class="field-input" rows="2">${esc(answer.attorneyDescription)}</textarea>
        </div>
        <div class="field" style="margin-top: 8px;">
          <label class="field-label" for="edit-ans-desc">Summary</label>
          <textarea id="edit-ans-desc" class="field-input" rows="2">${esc(answer.description)}</textarea>
        </div>
        <div class="exhibit-toolbar">
          <button type="button" class="btn btn-primary" onclick="saveAnswerDetails()">Save</button>
          <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
        </div>
      </div>
    `;
  }

  const pageCount = answer.pages.length;
  const pagesHtml = answer.pages.map((page, pIdx) => {
    const label = page.pageLabel || `Answer, Pg ${pIdx + 1}`;
    return `
      <div class="page-card" data-ref-page="${pIdx}">
        <div class="page-card-head">
          <strong>${icon("file")} ${esc(label)}</strong>
          <span class="row-actions">
            ${pageViewButton("answer", 0, pIdx, label)}
            <button type="button" class="btn-action btn-icon" onclick="moveAnswerPage(${pIdx}, -1)" ${pIdx === 0 ? "disabled" : ""} title="Move page up">${icon("up", `Move ${label} up`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveAnswerPage(${pIdx}, 1)" ${pIdx === pageCount - 1 ? "disabled" : ""} title="Move page down">${icon("down", `Move ${label} down`)}</button>
            <button type="button" class="btn-action btn-icon btn-danger" onclick="removeAnswerPage(${pIdx})" title="Delete page">${icon("trash", `Delete ${label}`)}</button>
          </span>
        </div>
        ${page.sourceFile ? `<small class="page-source">${esc(page.sourceFile)}</small>` : ""}
        ${pagePreviewHtml("answer", 0, pIdx, page, label)}
      </div>
    `;
  }).join("");

  // Collapsible like an exhibit (issue #76); the choice is saved per case with the other sections
  const sectionId = "answer";
  const open = collapseIsOpen(sectionId, true);
  return `
    <div class="exhibit-card" data-ref-kind="answer" data-ref-index="0">
      <div class="exhibit-card-head">
        ${collapseButtonHtml(sectionId, open, `<span class="exhibit-badge">Answer</span>`)}
        <span class="muted">${pageCount} page${pageCount === 1 ? "" : "s"}</span>
      </div>
      <div ${collapseBodyAttrs(sectionId, open)}>
      <div class="exhibit-toolbar">
        <button type="button" class="btn-action" onclick="document.getElementById('answerInput')?.click()" title="Add pages to the answer">${icon("plus")} Page</button>
        ${originalDownloadButtons(answer)}
        <button type="button" class="btn-action" data-requires-ai onclick="readTheAnswer()" title="Update the timeline and counts from what the answer says">${icon("refresh")} Read the answer</button>
        <button type="button" class="btn-action" onclick="changeDocumentCategory('answer', 0)" title="Move this document to evidence, the answer or discovery">${icon("tag")} Category</button>
        <button type="button" class="btn-action" onclick="editItem('answer')" title="Edit description and notes">${icon("edit")} Edit</button>
        <button type="button" class="btn-action btn-danger" onclick="confirmRemoveAnswer()" title="Delete the answer">${icon("trash")} Delete</button>
      </div>
      ${answer.userDescription
        ? `<p class="exhibit-note"><strong>Description:</strong> ${esc(answer.userDescription)}</p>`
        : `<p class="exhibit-note is-empty">No description yet.</p>`}
      ${answer.attorneyDescription ? `<p class="exhibit-note"><strong>Attorney notes:</strong> ${esc(answer.attorneyDescription)}</p>` : ""}
      ${answer.description ? `<p class="exhibit-note"><strong>Summary:</strong> ${esc(answer.description)}</p>` : ""}
      ${answer.readAt ? `<p class="exhibit-note">Last read ${esc(new Date(answer.readAt).toLocaleString())}</p>` : ""}
      <div class="pages-container">
        ${pagesHtml}
      </div>
      </div>
    </div>
  `;
}
