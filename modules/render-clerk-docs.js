// Function Module: renderClerkDocs

window.renderClerkDocs = function renderClerkDocs() {
  const listEl = document.getElementById("clerkDocsList");
  if (!listEl) return;

  const docs = window.caseData?.clerkDocs || [];

  if (docs.length === 0) {
    listEl.innerHTML = `<li class="panel-hint" style="list-style: none; margin-top: 8px;">No court filings uploaded yet.</li>`;
    return;
  }

  listEl.innerHTML = docs.map((doc, index) => {
    const title = doc.name || doc.id || `Filed Document #${index + 1}`;
    const pageCount = (doc.pages || []).length;
    const dateStr = doc.dateAdded ? new Date(doc.dateAdded).toLocaleDateString() : '';
    const badgeLabel = doc.id || `Filed Doc ${index + 1}`;
    const onCalendar = doc.uid ? (window.caseData?.clerkCalendarEvents || []).filter(evt => evt.sourceDocId === doc.uid).length : 0;
    const details = [
      `${pageCount} page${pageCount === 1 ? '' : 's'}`,
      doc.docType && doc.docType !== 'Other' ? doc.docType : '',
      dateStr,
      onCalendar ? `${onCalendar} calendar event${onCalendar === 1 ? '' : 's'}` : ''
    ].filter(Boolean);

    return `
      <li class="exhibit-card clerk-doc-card" style="list-style: none; margin-top: 12px; padding: 12px 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; flex-wrap: wrap; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 10px; flex: 1; min-width: 200px;">
            <span class="exhibit-badge">${esc(badgeLabel)}</span>
            <div style="display: flex; flex-direction: column;">
              <strong style="font-size: 0.95rem; line-height: 1.2;">${esc(title)}</strong>
              <small class="muted" style="margin-top: 2px;">${esc(details.join(' • '))}</small>
            </div>
          </div>
          <div class="exhibit-toolbar" style="margin: 0; display: flex; gap: 6px;">
            <button type="button" class="btn-action" data-find-clerk-dates="${index}" title="Read this document for hearing dates and deadlines">
              ${icon("calendar")} Find dates
            </button>
            <button type="button" class="btn-action" data-open-clerk-doc="${index}" title="View document">
              ${icon("file")} View
            </button>
            <button type="button" class="btn-action btn-danger" data-delete-clerk-doc="${index}" title="Delete document">
              ${icon("trash")} Delete
            </button>
          </div>
        </div>
      </li>
    `;
  }).join('');
};

window.openClerkDoc = function openClerkDoc(index) {
  const doc = window.caseData?.clerkDocs?.[index];
  if (!doc) return;

  if (doc.originalUrl) {
    return window.open(doc.originalUrl, '_blank');
  }

  let modal = document.getElementById("clerkDocPreviewModal");
  if (!modal) {
    modal = document.createElement("dialog");
    modal.id = "clerkDocPreviewModal";
    modal.className = "pleading-modal";
    document.body.appendChild(modal);
  }

  const pages = doc.pages || [];
  const pagesMarkup = pages.length > 0 ? pages.map((pg, pIdx) => `
    <div class="page-card" style="margin-bottom: 16px;">
      <div class="page-card-head" style="padding: 8px 12px;">
        <strong>${icon("file")} ${esc(pg.pageLabel || `Page ${pIdx + 1}`)}</strong>
        ${pageViewButton("clerk", index, pIdx, pg.pageLabel || `Page ${pIdx + 1}`)}
      </div>
      ${pg.imageBase64 ? `<img ${pageViewThumbAttrs("clerk", index, pIdx)} src="${esc(pg.imageBase64)}" style="max-width: 100%; height: auto; display: block; border-radius: 4px; margin-top: 8px;" alt="Page ${pIdx + 1}" />` : ''}
      ${!pg.imageBase64 && pg.rawText ? `<p class="page-text" ${pageViewThumbAttrs("clerk", index, pIdx)} style="white-space: pre-wrap; padding: 8px;">${esc(pg.rawText)}</p>` : ''}
    </div>
  `).join('') : '<p class="panel-hint">No rendered page previews available for this document.</p>';

  modal.innerHTML = `
    <div class="modal-header" style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border-color, #333); padding-bottom: 12px; margin-bottom: 16px;">
      <div>
        <h3 style="margin: 0;">${esc(doc.name || doc.id || 'Court Document')}</h3>
        <small class="muted">${pages.length} page${pages.length === 1 ? '' : 's'}</small>
      </div>
      <button type="button" class="btn-action" onclick="document.getElementById('clerkDocPreviewModal').close()">&times; Close</button>
    </div>
    <div class="modal-body" style="max-height: 75vh; overflow-y: auto;">
      ${pagesMarkup}
    </div>
  `;

  modal.showModal();
};

window.confirmDeleteClerkDoc = function confirmDeleteClerkDoc(index) {
  if (confirm("Are you sure you want to remove this court document?")) {
    window.caseData.clerkDocs.splice(index, 1);
    if (typeof window.markUnsynced === 'function') window.markUnsynced();
    if (typeof window.saveState === 'function') window.saveState();
    window.renderClerkDocs();
  }
};