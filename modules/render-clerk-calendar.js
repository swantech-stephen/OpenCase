// Function Module: renderClerkCalendar

window.renderClerkCalendar = function renderClerkCalendar() {
  const container = document.getElementById("clerkCalendarList");
  if (!container) return;

  const events = window.caseData?.clerkCalendarEvents || [];

  if (events.length === 0) {
    container.innerHTML = `<p class="panel-hint" style="margin-top: 8px;">No deadlines or filing dates set.</p>`;
    return;
  }

  // Sort events chronologically
  const sortedEvents = [...events].sort((a, b) => new Date(a.date) - new Date(b.date));

  container.innerHTML = sortedEvents.map((evt, index) => {
    const isDeadline = evt.type === 'deadline';
    const badgeClass = isDeadline ? 'badge-danger' : 'badge-info';
    const formattedDate = evt.date ? new Date(evt.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date';

    return `
      <div class="exhibit-card" style="margin-top: 8px; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center;">
        <div style="display: flex; flex-direction: column; gap: 4px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="exhibit-badge ${badgeClass}">${esc(evt.type || 'Event')}</span>
            <strong style="font-size: 0.95rem;">${esc(evt.title)}</strong>
          </div>
          <small class="muted">${formattedDate} ${evt.notes ? `• ${esc(evt.notes)}` : ''}</small>
        </div>
        <div class="row-actions">
          <button type="button" class="btn-action btn-danger btn-icon" onclick="deleteCalendarEvent(${index})" title="Delete event">
            ${icon("trash")}
          </button>
        </div>
      </div>
    `;
  }).join('');
};

window.showAddCalendarEventModal = function showAddCalendarEventModal() {
  let modal = document.getElementById("addCalendarEventModal");
  if (!modal) {
    modal = document.createElement("dialog");
    modal.id = "addCalendarEventModal";
    modal.className = "pleading-modal";
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="modal-header" style="margin:auto;display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border-color, #333); padding-bottom: 12px; margin-bottom: 16px;">
      <h3 style="margin: 0;">Add Calendar Event / Deadline</h3>
      <button type="button" class="btn-action" onclick="document.getElementById('addCalendarEventModal').close()">&times;</button>
    </div>
    <form id="calendarEventForm" onsubmit="saveCalendarEvent(event)">
      <div class="field" style="margin-bottom: 12px;">
        <label class="field-label" for="evt-title">Title / Description</label>
        <input type="text" id="evt-title" class="field-input" placeholder="e.g. Motion Response Due" required>
      </div>
      <div class="field" style="margin-bottom: 12px;">
        <label class="field-label" for="evt-date">Date</label>
        <input type="date" id="evt-date" class="field-input" required>
      </div>
      <div class="field" style="margin-bottom: 12px;">
        <label class="field-label" for="evt-type">Event Type</label>
        <select id="evt-type" class="field-input">
          <option value="Deadline">Deadline</option>
          <option value="Filing Date">Filing Date</option>
          <option value="Hearing">Hearing</option>
        </select>
      </div>
      <div class="field" style="margin-bottom: 16px;">
        <label class="field-label" for="evt-notes">Notes</label>
        <textarea id="evt-notes" class="field-input" rows="2" placeholder="Optional notes..."></textarea>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 8px;">
        <button type="button" class="btn" onclick="document.getElementById('addCalendarEventModal').close()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Event</button>
      </div>
    </form>
  `;

  modal.showModal();
};

window.saveCalendarEvent = function saveCalendarEvent(e) {
  e.preventDefault();
  if (!window.caseData.clerkCalendarEvents) window.caseData.clerkCalendarEvents = [];

  const title = document.getElementById("evt-title").value;
  const date = document.getElementById("evt-date").value;
  const type = document.getElementById("evt-type").value;
  const notes = document.getElementById("evt-notes").value;

  window.caseData.clerkCalendarEvents.push({ title, date, type, notes });

  if (typeof window.markUnsynced === 'function') window.markUnsynced();
  if (typeof window.saveState === 'function') window.saveState();

  document.getElementById("addCalendarEventModal").close();
  window.renderClerkCalendar();
};

window.deleteCalendarEvent = function deleteCalendarEvent(index) {
  if (confirm("Remove this calendar event?")) {
    window.caseData.clerkCalendarEvents.splice(index, 1);
    if (typeof window.markUnsynced === 'function') window.markUnsynced();
    if (typeof window.saveState === 'function') window.saveState();
    window.renderClerkCalendar();
  }
};