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

  // Previous / next month arrows move off the earliest event's month
  const shift = window.clerkCalendarShift || 0;
  if (shift) {
    const moved = new Date(year, month + shift, 1);
    year = moved.getFullYear();
    month = moved.getMonth();
  }

  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startDayOfWeek = firstDay.getDay();

  const monthStr = String(month + 1).padStart(2, '0');
  const todayStr = now.toISOString().split('T')[0];
  const monthName = firstDay.toLocaleString('default', { month: 'long', year: 'numeric' });

  // 1. Build Visual Calendar Grid HTML
  let gridHtml = `
    <div class="calendar-month-bar">
      <button type="button" class="btn-action btn-icon" onclick="shiftClerkCalendar(-1)" aria-label="Previous month" title="Previous month">${icon('prev')}</button>
      <strong class="calendar-month-name" aria-live="polite">${monthName}</strong>
      <button type="button" class="btn-action btn-icon" onclick="shiftClerkCalendar(1)" aria-label="Next month" title="Next month">${icon('next')}</button>
    </div>
    <div class="calendar-grid" style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 1px; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; background: var(--border);">
      ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => 
        `<div style="background: var(--surface-2); padding: 6px 2px; text-align: center; font-size: 0.75rem; font-weight: bold; color: var(--text-muted);">${d}</div>`
      ).join('')}
  `;

  // Blank leading cells
  for (let i = 0; i < startDayOfWeek; i++) {
    gridHtml += `<div style="min-height: 52px; background: var(--surface); opacity: 0.3;"></div>`;
  }

  // Month days
  for (let day = 1; day <= daysInMonth; day++) {
    const dayPad = String(day).padStart(2, '0');
    const dateKey = `${year}-${monthStr}-${dayPad}`;
    const dayEvents = eventMap[dateKey] || [];
    const isToday = dateKey === todayStr;

    const markers = dayEvents.map(evt => {
      const isDeadline = evt.type === 'Deadline';
      const bgColor = isDeadline ? 'var(--danger-solid)' : 'var(--accent)';
      return `<div title="${esc(evt.title)} (${esc(evt.type)})" style="background: ${bgColor}; color: ${isDeadline ? 'var(--on-solid)' : 'var(--on-accent)'}; font-size: 0.65rem; padding: 1px 4px; border-radius: 3px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: default;">${esc(evt.title)}</div>`;
    }).join('');

    gridHtml += `
      <div style="min-height: 52px; padding: 4px; background: var(--surface); ${isToday ? 'box-shadow: inset 0 0 0 2px var(--accent);' : ''}; overflow: hidden;">
        <span style="font-size: 0.75rem; font-weight: bold; color: ${isToday ? 'var(--accent)' : 'var(--text)'};">${day}</span>
        <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${markers}</div>
      </div>
    `;
  }

  gridHtml += `</div>`;

  // 2. Build Itemized Event List Cards Below Grid
  let listHtml = '';
  if (events.length === 0) {
    listHtml = `<p class="panel-hint" style="margin-top: 10px;">No upcoming deadlines or court dates logged.</p>`;
  } else {
    const sortedEvents = [...events].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time || '').localeCompare(String(b.time || '')));
    listHtml = sortedEvents.map((evt) => {
      const originalIndex = events.indexOf(evt);
      const isDeadline = evt.type === 'Deadline';
      const badgeColor = isDeadline ? 'var(--danger-solid)' : 'var(--accent)';
      const formattedDate = evt.date ? new Date(evt.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date';
      const details = [formattedDate, evt.time ? ClerkDates.formatTime(evt.time) : '', evt.location || '', evt.notes || ''].filter(Boolean);

      return `
        <div class="exhibit-card calendar-event-card" style="margin-top: 8px; padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; background: var(--surface); border: 1px solid var(--border); border-radius: 6px;">
          <div style="display: flex; flex-direction: column; gap: 2px; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <span class="exhibit-badge" style="background: ${badgeColor}; color: ${isDeadline ? 'var(--on-solid)' : 'var(--on-accent)'}; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px;">${esc(evt.type || 'Event')}</span>
              <strong style="font-size: 0.9rem; color: var(--text);">${esc(evt.title)}</strong>
            </div>
            <small class="muted" style="color: var(--text-muted);">${details.map(esc).join(' • ')}</small>
            ${calendarSourceHtml(evt, originalIndex)}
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

window.shiftClerkCalendar = function shiftClerkCalendar(delta) {
  window.clerkCalendarShift = (window.clerkCalendarShift || 0) + delta;
  window.renderClerkCalendar();
};

window.showAddCalendarEventModal = function showAddCalendarEventModal() {
  let modal = document.getElementById("addCalendarEventModal");
  if (!modal) {
    modal = document.createElement("dialog");
    modal.id = "addCalendarEventModal";
    modal.className = "pleading-modal";
    modal.style = ` {
    margin: auto;
    color: var(--text);
    padding: 12px;
    border-radius: 8px;
}`
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="modal-header" style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 12px; margin-bottom: 16px;">
      <h3 style="margin: 0; color: var(--text);">Add Calendar Event / Deadline</h3>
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
          <option value="Trial">Trial</option>
          <option value="Conference">Conference</option>
          <option value="Service Date">Service Date</option>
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

  document.getElementById("addCalendarEventModal").close();
  window.clerkCalendarShift = 0;
  window.renderAll();
};

window.deleteCalendarEvent = function deleteCalendarEvent(index) {
  if (confirm("Remove this calendar event?")) {
    window.caseData.clerkCalendarEvents.splice(index, 1);
    window.renderAll();
  }
};

/** The link under an event that came from a clerk document: opens that document at the page it was read from. */
window.calendarSourceHtml = function calendarSourceHtml(evt, index) {
  if (!evt.sourceDocId) return '';
  const docIdx = ClerkDatesAI.findDocIndex(window.caseData, evt);
  if (docIdx < 0) return `<small class="muted">From a document that has been removed</small>`;
  const label = `${evt.sourceDocName || window.caseData.clerkDocs[docIdx].name || 'Clerk document'}${evt.sourcePage ? `, Pg ${evt.sourcePage}` : ''}`;
  const hint = `Open the source${evt.sourceQuote ? `: “${evt.sourceQuote}”` : ''}`;
  return `<button type="button" class="btn-link calendar-source" onclick="openCalendarSource(${index}, this)" title="${esc(hint)}" aria-haspopup="dialog">${icon('file')} <span>${esc(label)}</span></button>`;
};

window.openCalendarSource = function openCalendarSource(index, trigger) {
  const evt = window.caseData?.clerkCalendarEvents?.[index];
  const docIdx = ClerkDatesAI.findDocIndex(window.caseData, evt);
  if (docIdx < 0) return notify('The document this event came from has been removed.', 'info');
  const pageCount = window.caseData.clerkDocs[docIdx].pages?.length || 0;
  if (typeof window.openPageViewer === 'function' && pageCount) {
    window.openPageViewer('clerk', docIdx, Math.min(Math.max((evt.sourcePage || 1) - 1, 0), pageCount - 1), trigger);
  } else {
    window.openClerkDoc(docIdx);
  }
};