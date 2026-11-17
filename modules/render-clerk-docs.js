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
            <button type="button" class="btn-action btn-icon" data-page-view="clerk:0:0" onclick="openPageViewer('clerk', ${index}, 0, this)" title="View Filed Doc 1, Pg 1 full size" aria-label="View Filed Doc 1, Pg 1 full size" aria-haspopup="dialog"><svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true"><path d="M15 3h6v6"></path><path d="M9 21H3v-6"></path><path d="m21 3-7 7"></path><path d="m3 21 7-7"></path></svg></button>
            <button type="button" class="btn-action btn-danger" data-delete-clerk-doc="${index}" title="Delete document">
              ${icon("trash")} Delete
            </button>
          </div>
        </div>
      </li>
    `;
  }).join('');
};

window.confirmDeleteClerkDoc = function confirmDeleteClerkDoc(index) {
  if (confirm("Are you sure you want to remove this court document?")) {
    window.caseData.clerkDocs.splice(index, 1);
    if (typeof window.markUnsynced === 'function') window.markUnsynced();
    if (typeof window.saveState === 'function') window.saveState();
    window.renderClerkDocs();
  }
};