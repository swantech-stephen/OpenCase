// Function Module: renderTimeline
window.renderTimeline = function renderTimeline() {
  const container = document.getElementById("timelineList");
  if (!container) return;

  const items = caseData.timeline || [];

  // 1. Form for adding a new event (including the other side's admission status)
  let html = `
    <div class="timeline-add-box">
      <div class="timeline-add-grid">
        <div class="field">
          <label class="field-label" for="new-tl-date">Date</label>
          <input id="new-tl-date" class="field-input" type="text" placeholder="e.g. Oct 12, 2025" />
        </div>
        <div class="field">
          <label class="field-label" for="new-tl-event">What happened</label>
          <input id="new-tl-event" class="field-input timeline-detail-input" type="text" placeholder="Type # to cite an exhibit" />
        </div>
        <button type="button" class="btn btn-primary" onclick="addTimelineItem()">${icon("plus")} Add event</button>
      </div>
      <div class="timeline-add-grid">
        <div class="field">
          <label class="field-label" for="new-tl-status">Other side's position</label>
          <select id="new-tl-status" class="field-input">${timelineStatusOptions("Pending")}</select>
        </div>
        <div class="field">
          <label class="field-label" for="new-tl-response">Their response or your notes (optional)</label>
          <input id="new-tl-response" class="field-input" type="text" />
        </div>
      </div>
    </div>
  `;

  if (items.length === 0) {
    html += `<p class="muted" style="text-align: center; padding: 10px;">No events yet.</p>`;
  } else {
    // 2. Existing events
    html += items.map((t, idx) => {
      const isEditing = editingState?.category === 'timeline' && editingState?.index === idx;
      const isFirst = idx === 0;
      const isLast = idx === items.length - 1;

      const dateVal = typeof t === 'object' ? (t.date || '') : '';
      const eventVal = typeof t === 'object' ? (t.event || '') : t;
      const responseVal = typeof t === 'object' ? (t.response || '') : '';
      const statusVal = typeof t === 'object' ? (t.status || 'Pending') : 'Pending';

      if (isEditing) {
        return `
          <div class="timeline-item is-editing">
            <div class="timeline-add-grid">
              <div class="field">
                <label class="field-label" for="edit-tl-date">Date</label>
                <input id="edit-tl-date" class="field-input" type="text" value="${esc(dateVal)}" />
              </div>
              <div class="field">
                <label class="field-label" for="edit-tl-event">What happened</label>
                <input id="edit-tl-event" class="field-input timeline-detail-input" type="text" value="${esc(eventVal)}" />
              </div>
            </div>
            <div class="timeline-add-grid">
              <div class="field">
                <label class="field-label" for="edit-tl-status">Other side's position</label>
                <select id="edit-tl-status" class="field-input">${timelineStatusOptions(statusVal)}</select>
              </div>
              <div class="field">
                <label class="field-label" for="edit-tl-response">Their response or your notes</label>
                <input id="edit-tl-response" class="field-input" type="text" value="${esc(responseVal)}" />
              </div>
            </div>
            <div class="exhibit-toolbar">
              <button type="button" class="btn btn-primary" onclick="saveInlineEdit('timeline', ${idx})">Save</button>
              <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
            </div>
          </div>
        `;
      }

      // Escape first, then turn #[Exhibit …] citations into tags
      const formattedEvent = esc(eventVal).replace(
        /#\[([^\]]+)\]/g,
        (match, tag) => `<span class="exhibit-tag">${icon("tag")}${tag}</span>`
      );
      const statusClass = TIMELINE_STATUS_BADGES[statusVal] || "";

      return `
        <div class="timeline-item">
          <div class="timeline-row">
            <div class="timeline-main">
              <span class="timeline-date ${dateVal ? "" : "is-undated"}">${dateVal ? esc(dateVal) : "Undated"}</span>
              <span class="timeline-event">${formattedEvent}</span>
              <span class="badge ${statusClass}">${esc(TIMELINE_STATUS_LABELS[statusVal] || statusVal)}</span>
            </div>
            <span class="row-actions">
              <button type="button" class="btn-action btn-icon" onclick="moveTimelineItem(${idx}, -1)" ${isFirst ? "disabled" : ""} title="Move up">${icon("up", "Move event up")}</button>
              <button type="button" class="btn-action btn-icon" onclick="moveTimelineItem(${idx}, 1)" ${isLast ? "disabled" : ""} title="Move down">${icon("down", "Move event down")}</button>
              <button type="button" class="btn-action btn-icon" onclick="editItem('timeline', ${idx})" title="Edit">${icon("edit", "Edit event")}</button>
              <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveTimelineItem(${idx})" title="Delete">${icon("trash", "Delete event")}</button>
            </span>
          </div>
          ${responseVal ? `<div class="timeline-response"><strong>Response:</strong> <em>${esc(responseVal)}</em></div>` : ''}
        </div>
      `;
    }).join("");
  }

  container.innerHTML = html;
  saveCaseState(); // add/move/edit timeline actions re-render here without going through renderAll

  container.querySelectorAll('.timeline-detail-input').forEach(input => {
    attachHashtagAutocomplete(input);
  });
}
