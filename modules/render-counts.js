// Function Module: renderCounts
window.renderCounts = function renderCounts() {
  const container = document.getElementById("countsList");
  if (!container) return;

  const role = caseData.partyRole;
  const items = caseData.counts || [];
  const filter = sideFilters.counts || "all";
  const answeredCount = items.filter(item => item.answer.trim()).length;
  const waitingOnUs = PartySide.awaitingOurResponse("counts", items, role).length;

  let html = `
    <div class="section-header">
      <span class="muted">${items.length ? `${items.length} ${items.length === 1 ? "count" : "counts"}, ${answeredCount} answered. ${waitingOnUs} waiting on your answer.` : "No counts yet."}</span>
      <span class="row-actions">
        <button type="button" class="btn-action" data-requires-ai onclick="generateCountsDraft()">${icon("refresh")} Draft with AI</button>
      </span>
    </div>
    ${items.length ? sideFilterBar("counts", items) : ""}
  `;

  const shown = items.map((item, idx) => idx).filter(idx => filter === "all" || PartySide.filterBySide([items[idx]], filter, role).length);
  if (items.length && shown.length === 0) {
    html += `<p class="muted" style="text-align: center; padding: 10px;">No counts on this side.</p>`;
  }

  html += shown.map(idx => {
    const item = items[idx];
    const isEditing = editingState?.category === "counts" && editingState?.index === idx;
    const label = `Count ${getRoman(idx + 1)}`;
    // Who answers a count depends on who brought it: the other side answers ours, we answer theirs
    const theirs = PartySide.isTheirs(item, role);
    const answerLabel = theirs ? "Your answer or defense" : "Their answer or defense";
    const answerPlaceholder = theirs
      ? "e.g. Denied. Defendant paid every invoice that was due…"
      : "Leave blank until they answer";
    const up = visibleNeighbor("counts", items, idx, -1);
    const down = visibleNeighbor("counts", items, idx, 1);

    if (isEditing) {
      return `
        <div class="timeline-item is-editing">
          ${sideSelect("edit-count-side", item.servedBy, "Asserted by")}
          <div class="field discovery-field">
            <label class="field-label" for="edit-count-title">${label}: name of the count</label>
            <input id="edit-count-title" class="field-input" type="text" value="${esc(item.title)}" placeholder="e.g. Breach of contract" />
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-count-description">What the count says. Type # to cite an exhibit</label>
            <textarea id="edit-count-description" class="field-input count-detail-input" rows="5">${esc(item.description)}</textarea>
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-count-answer">${answerLabel}</label>
            <textarea id="edit-count-answer" class="field-input" rows="3" placeholder="${esc(answerPlaceholder)}">${esc(item.answer)}</textarea>
          </div>
          <div class="field discovery-field" style="margin-top: 4px;">
            <label class="field-checkbox" style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
              <input type="checkbox" id="edit-count-filed" ${item.filed ? "checked" : ""} />
              <span>Mark as filed with court (locks against accidental edits)</span>
            </label>
          </div>
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveCount(${idx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    // Escape first, then turn #[Exhibit …] citations into tags and §[…] citations into statute tags
    const description = esc(item.description)
      .replace(/#\[([^\]]+)\]/g, (match, tag) => exhibitTagHtml(tag))
      .replace(/§\[([^\]]+)\]/g, (match, tag) => statuteTagHtml(tag));
    return `
      <div class="timeline-item">
        <div class="timeline-row">
          <div class="discovery-main">
            <div class="discovery-heading">
              <strong>${label}${item.title ? ` – ${esc(item.title)}` : ""}</strong>
              ${sideBadge(item)}
              ${responseBadge("counts", item)}
              ${filedBadge(item)}
            </div>
            <div class="discovery-text">${description}</div>
            ${item.answer.trim() ? `<div class="discovery-response"><strong>${theirs ? "Your answer" : "Their answer"}:</strong> ${esc(item.answer)}</div>` : ""}
            ${sourceTagsHtml(item)}
            ${typeof limitationLineHtml === "function" ? limitationLineHtml(idx) : ""}
          </div>
          <span class="row-actions">
            <button type="button" class="btn-action btn-icon" onclick="openLimitations(${idx})" title="Time limit to file">${icon("clock", "Time limit to file")}</button>
            <button type="button" class="btn-action btn-icon ${item.filed ? "is-filed-btn" : ""}" onclick="toggleFiledItem('counts', ${idx})" title="${item.filed ? `Unlock filed ${label}` : `Mark ${label} as filed (locks against accidental edits)`}">${icon(item.filed ? "lock" : "unlock", item.filed ? "Unlock" : "Lock")}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveCount(${idx}, -1)" ${up < 0 ? "disabled" : ""} title="Move up">${icon("up", `Move ${label} up`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveCount(${idx}, 1)" ${down < 0 ? "disabled" : ""} title="Move down">${icon("down", `Move ${label} down`)}</button>
            ${commentButtonHtml("counts", idx, `${label}${item.title ? ` – ${item.title}` : ""}`)}
            <button type="button" class="btn-action btn-icon" onclick="editItem('counts', ${idx})" title="Edit">${icon("edit", `Edit ${label}`)}</button>
            <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveCount(${idx})" title="Delete">${icon("trash", `Delete ${label}`)}</button>
          </span>
        </div>
      </div>
    `;
  }).join("");

  html += `
    <div class="timeline-add-box discovery-add-box">
      ${sideSelect("new-count-side", PartySide.defaultSide("counts", role, "manual"), "Asserted by")}
      <div class="field discovery-field">
        <label class="field-label" for="new-count-title">New count: name</label>
        <input id="new-count-title" class="field-input" type="text" placeholder="e.g. Breach of contract" />
      </div>
      <div class="field discovery-field">
        <label class="field-label" for="new-count-description">What the count says, in plain words. Type # to cite an exhibit</label>
        <textarea id="new-count-description" class="field-input count-detail-input" rows="4" placeholder="e.g. Defendant failed to pay five invoices for work we completed…"></textarea>
      </div>
      <div class="field discovery-field">
        <label class="field-label" for="new-count-answer">Answer or defense (optional)</label>
        <textarea id="new-count-answer" class="field-input" rows="2" placeholder="Leave blank until the other side answers, or write your own answer to a count they brought"></textarea>
      </div>
      <div class="exhibit-toolbar">
        <button type="button" class="btn btn-primary" onclick="addCount()">${icon("plus")} Add count</button>
      </div>
    </div>
  `;

  container.innerHTML = html;
  container.querySelectorAll(".count-detail-input").forEach(input => attachHashtagAutocomplete(input));
}
