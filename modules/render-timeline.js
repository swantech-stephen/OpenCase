// Function Module: renderTimeline
window.renderTimeline = function renderTimeline() {
  const container = document.getElementById("timelineList");
  if (!container) return;

  const role = caseData.partyRole;
  const items = caseData.timeline || [];
  const filter = sideFilters.timeline || "all";
  const waitingOnUs = PartySide.awaitingOurResponse("timeline", items, role).length;

  // 1. Form for adding a new event (including the admission status)
  // The form asks for the two things an entry needs; who asked, the response and the served date are under
  // More options (which stays open once opened)
  let html = `
    <div class="timeline-add-box">
      <div class="timeline-add-grid timeline-add-main">
        ${factKindSelect("new-tl-kind", "", "newFactKindChanged(this.value)")}
        <div class="field">
          <label class="field-label" for="new-tl-date">Date</label>
          <input id="new-tl-date" class="field-input" type="text" placeholder="e.g. Oct 12, 2025" />
        </div>
        <div class="field">
          <label class="field-label" for="new-tl-event">What happened</label>
          <input id="new-tl-event" class="field-input timeline-detail-input" type="text" placeholder="Type # to cite an exhibit" />
        </div>
        <div class="field" hidden>
          <label class="field-label" for="new-tl-testimony">The account, in your own words (as long as you like)</label>
          <textarea id="new-tl-testimony" class="field-input" rows="7" placeholder="Tell everything you remember. Afterwards, Split into atomic facts turns it into one-sentence facts for you to add."></textarea>
        </div>
        <button type="button" class="btn btn-primary" onclick="addTimelineItem()">${icon("plus")} Add event</button>
      </div>
      ${addMoreOptions("timeline", `
        ${sideSelect("new-tl-side", PartySide.defaultSide("timeline", role, "manual"), "Admission requested by")}
        <div class="field">
          <label class="field-label" for="new-tl-status">Response so far</label>
          <select id="new-tl-status" class="field-input">${timelineStatusOptions("Pending")}</select>
        </div>
        <div class="field">
          <label class="field-label" for="new-tl-response">Response or notes (optional)</label>
          <input id="new-tl-response" class="field-input" type="text" />
        </div>
        ${servedOnField("new-tl-served", "")}`, "Who asked for the admission, the response so far, date served")}
    </div>
  `;

  if (items.length === 0) {
    html += `<p class="muted" style="text-align: center; padding: 10px;">No events yet.</p>`;
  } else {
    html += `
      <div class="section-header">
        <span class="muted">${waitingOnUs} ${waitingOnUs === 1 ? "event" : "events"} from the other side waiting on your response.</span>
        ${PartySide.sideCounts(items, role).theirs ? `<span class="row-actions">
          <button type="button" class="btn" onclick="suggestDiscoveryResponses('admissions')" title="Propose responses to the other side's unanswered requests for admission, for you to review">${icon("plus")} Suggest responses</button>
          <button type="button" class="btn" onclick="draftDiscoveryResponses('admissions')" title="Create our responses to their requests for admission">${icon("file")} Draft our responses</button>
        </span>` : ""}
      </div>
      ${sourceSummaryHtml()}
      <div class="list-controls">${sideFilterBar("timeline", items)}${factKindFilterBar(items)}${listOrderSelect("timeline")}</div>
    `;
    const order = listOrderOf("timeline");
    const filtered = items.map((t, idx) => idx).filter(idx => filter === "all" || PartySide.filterBySide([items[idx]], filter, role).length).filter(idx => factKindMatches(items[idx])).filter(idx => sourceFilterMatches(items[idx]));
    const shown = ListOrder.sort(filtered, order, idx => items[idx] && items[idx].date);
    // Newest first shows the stored list reversed, so "up" on screen is later in the list
    const canMove = ListOrder.manual(order);
    const upDir = order === "newest" ? 1 : -1;
    if (shown.length === 0) html += `<p class="muted" style="text-align: center; padding: 10px;">No events on this side.</p>`;

    // Which drafts repeat each fact, worked out once for the whole list
    const usedIn = (caseData.drafts || []).length ? FactUsage.index(caseData) : null;

    // 2. Existing events
    html += shown.map(idx => {
      const t = items[idx];
      const isEditing = editingState?.category === 'timeline' && editingState?.index === idx;
      const isFirst = visibleNeighbor("timeline", items, idx, upDir) < 0;
      const isLast = visibleNeighbor("timeline", items, idx, -upDir) < 0;
      const theirs = PartySide.isTheirs(t, role);

      const dateVal = typeof t === 'object' ? (t.date || '') : '';
      const eventVal = typeof t === 'object' ? (t.event || '') : t;
      const responseVal = typeof t === 'object' ? (t.response || '') : '';
      const statusVal = typeof t === 'object' ? (t.status || 'Pending') : 'Pending';

      if (isEditing) {
        return `
          <div class="timeline-item is-editing">
            ${sideSelect("edit-tl-side", t.servedBy, "Admission requested by")}
            <div class="timeline-add-grid">
              <div class="field">
                <label class="field-label" for="edit-tl-date">Date</label>
                <input id="edit-tl-date" class="field-input" type="text" value="${esc(dateVal)}" />
              </div>
              <div class="field">
                <label class="field-label" for="edit-tl-event">What happened</label>
                ${FactKind.isTestimony(t)
                  ? `<textarea id="edit-tl-event" class="field-input" rows="9">${esc(eventVal)}</textarea>`
                  : `<input id="edit-tl-event" class="field-input timeline-detail-input" type="text" value="${esc(eventVal)}" />`}
              </div>
            </div>
            <div class="timeline-add-grid">
              <div class="field">
                <label class="field-label" for="edit-tl-status">${theirs ? "Our position" : "Other side's position"}</label>
                <select id="edit-tl-status" class="field-input">${timelineStatusOptions(statusVal)}</select>
              </div>
              <div class="field">
                <label class="field-label" for="edit-tl-response">${theirs ? "Your response or notes" : "Their response or your notes"}</label>
                <input id="edit-tl-response" class="field-input" type="text" value="${esc(responseVal)}" />
              </div>
              ${servedOnField("edit-tl-served", t.servedOn, t.extendedTo)}
              ${factKindSelect("edit-tl-kind", FactKind.kindOf(t))}
              <div class="field">
                <label class="field-label" for="edit-tl-location">Location (optional, for the story export)</label>
                <input id="edit-tl-location" class="field-input" type="text" value="${esc(t.location || "")}" placeholder="33.7490, -84.3880 or a Google Maps link" />
              </div>
              <div class="field" style="grid-column: 1 / -1; margin-top: 4px;">
                <label class="field-checkbox" style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
                  <input type="checkbox" id="edit-tl-filed" ${t.filed ? "checked" : ""} />
                  <span>Mark as filed with court (locks against accidental edits)</span>
                </label>
              </div>
            </div>
            <div class="exhibit-toolbar">
              <button type="button" class="btn btn-primary" onclick="saveInlineEdit('timeline', ${idx})">Save</button>
              <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
            </div>
          </div>
        `;
      }

      // Escape first, then turn #[Exhibit …] citations into tags and §[…] citations into statute tags
      const formattedEvent = esc(eventVal)
        .replace(/#\[([^\]]+)\]/g, (match, tag) => exhibitTagHtml(tag))
        .replace(/§\[([^\]]+)\]/g, (match, tag) => statuteTagHtml(tag));

      return `
        <div class="timeline-item" data-timeline-index="${idx}">
          <div class="timeline-row">
            <div class="timeline-main">
              <span class="timeline-date ${dateVal ? "" : "is-undated"}">${dateVal ? esc(dateVal) : "Undated"}</span>
              <span class="timeline-event${FactKind.isTestimony(t) ? " is-testimony" : ""}">${formattedEvent}</span>
              ${factKindBadge(t)}
              ${sideBadge(t)}
              ${FactKind.isTestimony(t) ? "" : responseBadge("timeline", t)}
              ${filedBadge(t)}
              ${factUsedBadge(idx, t, usedIn)}
              ${typeof t === "object" && Stipulations.isStipulated(caseData, t) ? `<span class="badge badge-stipulated" title="Both sides agree to this fact (Stipulations)">Stipulated</span>` : ""}
              ${judicialNoticeBadge(t)}
            </div>
            <span class="row-actions">
              <button type="button" class="btn-action btn-icon ${t.filed ? "is-filed-btn" : ""}" onclick="toggleFiledItem('timeline', ${idx})" title="${t.filed ? "Unlock filed event" : "Mark as filed (locks against accidental edits)"}">${icon(t.filed ? "lock" : "unlock", t.filed ? "Unlock" : "Lock")}</button>
              ${canMove ? `<button type="button" class="btn-action btn-icon" onclick="moveTimelineItem(${idx}, ${upDir})" ${isFirst ? "disabled" : ""} title="Move up">${icon("up", "Move event up")}</button>
              <button type="button" class="btn-action btn-icon" onclick="moveTimelineItem(${idx}, ${-upDir})" ${isLast ? "disabled" : ""} title="Move down">${icon("down", "Move event down")}</button>` : ""}
              ${commentButtonHtml("timeline", idx, `Fact${dateVal ? `, ${dateVal}` : ""}`)}
              ${findResponseButtonHtml("timeline", idx, t)}
              ${findSourceButtonHtml(idx, t)}
              <button type="button" class="btn-action btn-icon" onclick="editItem('timeline', ${idx})" title="Edit">${icon("edit", "Edit event")}</button>
              <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveTimelineItem(${idx})" title="Delete">${icon("trash", "Delete event")}</button>
            </span>
          </div>
          ${typeof t === 'object' && t.location ? timelineLocationHtml(t.location) : ''}
          ${responseVal ? `<div class="timeline-response"><strong>Response:</strong> <em>${esc(responseVal)}</em></div>` : ''}
          ${sourceTagsHtml(t)}
          ${typeof t === 'object' ? deadlineLineHtml("admissions", t) : ""}
          ${findResponseHtml("timeline", idx, t)}
          ${findSourceHtml(idx, t)}
          ${testimonyToolsHtml(idx, t)}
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
