// Function Module: renderClerkCalendar

window.renderClerkCalendar = function renderClerkCalendar() {
  const container = document.getElementById("clerkCalendarList");
  if (!container) return;

  const events = window.caseData?.clerkCalendarEvents || [];

  // Group events by YYYY-MM-DD
  const eventMap = {};
  events.forEach((evt, originalIndex) => {
    if (!evt.date) return;
    const dateKey = evt.date.split('T')[0];
    if (!eventMap[dateKey]) eventMap[dateKey] = [];
    eventMap[dateKey].push({ ...evt, originalIndex });
  });

  const validKeys = Object.keys(eventMap).sort();

  // Determine view date: use earliest event date or default to current date
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth(); // 0-indexed

  if (validKeys.length > 0) {
    const [yearStr, monthStr] = validKeys[0].split('-');
    year = parseInt(yearStr, 10);
    month = parseInt(monthStr, 10) - 1;
  }

  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startDayOfWeek = firstDay.getDay();

  const monthStr = String(month + 1).padStart(2, '0');
  const todayStr = now.toISOString().split('T')[0];
  const monthName = firstDay.toLocaleString('default', { month: 'long', year: 'numeric' });

  // 1. Build Visual Calendar Grid HTML
  let gridHtml = `
    <div style="margin-bottom: 8px; font-weight: bold; text-align: center; font-size: 0.95rem; color: var(--text-color, inherit);">${monthName}</div>
    <div class="calendar-grid" style="display: grid; grid-template-columns: repeat(7, 1fr); gap: 1px; border: 1px solid var(--border-color, #ccc); border-radius: 6px; overflow: hidden; background: var(--border-color, #ccc);">
      ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => 
        `<div style="background: var(--bg-subtle, rgba(0,0,0,0.05)); padding: 6px 2px; text-align: center; font-size: 0.75rem; font-weight: bold; color: var(--muted, #666);">${d}</div>`
      ).join('')}
  `;

  // Blank leading cells
  for (let i = 0; i < startDayOfWeek; i++) {
    gridHtml += `<div style="min-height: 52px; background: var(--panel-bg, var(--bg-color, #fff)); opacity: 0.3;"></div>`;
  }

  // Month days
  for (let day = 1; day <= daysInMonth; day++) {
    const dayPad = String(day).padStart(2, '0');
    const dateKey = `${year}-${monthStr}-${dayPad}`;
    const dayEvents = eventMap[dateKey] || [];
    const isToday = dateKey === todayStr;

    const markers = dayEvents.map(evt => {
      const isDeadline = evt.type === 'Deadline';
      const bgColor = isDeadline ? 'var(--danger-color, #dc3545)' : 'var(--primary-color, #007bff)';
      return `<div title="${esc(evt.title)} (${esc(evt.type)})" style="background: ${bgColor}; color: #ffffff; font-size: 0.65rem; padding: 1px 4px; border-radius: 3px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: default;">${esc(evt.title)}</div>`;
    }).join('');

    gridHtml += `
      <div style="min-height: 52px; padding: 4px; background: var(--panel-bg, var(--bg-color, #fff)); ${isToday ? 'box-shadow: inset 0 0 0 2px var(--primary-color, #007bff);' : ''}">
        <span style="font-size: 0.75rem; font-weight: bold; color: ${isToday ? 'var(--primary-color, #007bff)' : 'var(--text-color, inherit)'};">${day}</span>
        <div>${markers}</div>
      </div>
    `;
  }

  gridHtml += `</div>`;

  // 2. Build Itemized Event List Cards Below Grid
  let listHtml = '';
  if (events.length === 0) {
    listHtml = `<p class="panel-hint" style="margin-top: 10px;">No upcoming deadlines or court dates logged.</p>`;
  } else {
    const sortedEvents = [...events].sort((a, b) => new Date(a.date) - new Date(b.date));
    listHtml = sortedEvents.map((evt) => {
      const originalIndex = events.indexOf(evt);
      const isDeadline = evt.type === 'Deadline';
      const badgeColor = isDeadline ? 'var(--danger-color, #dc3545)' : 'var(--primary-color, #007bff)';
      const formattedDate = evt.date ? new Date(evt.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date';

      return `
        <div class="exhibit-card" style="margin-top: 8px; padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; background: var(--panel-bg, transparent); border: 1px solid var(--border-color, #ccc); border-radius: 6px;">
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <div style="display: flex; align-items: center; gap: 6px;">
              <span class="exhibit-badge" style="background: ${badgeColor}; color: #fff; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px;">${esc(evt.type || 'Event')}</span>
              <strong style="font-size: 0.9rem; color: var(--text-color, inherit);">${esc(evt.title)}</strong>
            </div>
            <small class="muted" style="color: var(--muted, #666);">${formattedDate}${evt.notes ? ` • ${esc(evt.notes)}` : ''}</small>
          </div>
          <button type="button" class="btn-action btn-danger btn-icon" onclick="deleteCalendarEvent(${originalIndex})" title="Delete event">
            ${typeof icon === "function" ? icon("trash") : "Delete"}
          </button>
        </div>
      `;
    }).join('');
  }

  container.innerHTML = gridHtml + `<div style="margin-top: 12px;">${listHtml}</div>`;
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
    <div class="modal-header" style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border-color, #ccc); padding-bottom: 12px; margin-bottom: 16px;">
      <h3 style="margin: 0; color: var(--text-color, inherit);">Add Calendar Event / Deadline</h3>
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