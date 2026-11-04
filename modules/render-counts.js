// Function Module: renderCounts
window.renderCounts = function renderCounts() {
  const container = document.getElementById("countsList");
  if (!container) return;

  const items = caseData.counts || [];
  const isDefense = caseData.partyRole === "DEFENDANT";
  const answerLabel = isDefense ? "Your answer or defense" : "Their answer or defense";
  const answerPlaceholder = isDefense
    ? "e.g. Denied. Defendant paid every invoice that was due…"
    : "Leave blank until they answer";
  const answeredCount = items.filter(item => item.answer.trim()).length;

  let html = `
    <div class="section-header">
      <span class="muted">${items.length ? `${items.length} ${items.length === 1 ? "count" : "counts"}, ${answeredCount} answered` : "No counts yet."}</span>
      <span class="row-actions">
        <button type="button" class="btn-action" data-requires-ai onclick="generateCountsDraft()">${icon("refresh")} Draft with AI</button>
      </span>
    </div>
  `;

  html += items.map((item, idx) => {
    const isEditing = editingState?.category === "counts" && editingState?.index === idx;
    const label = `Count ${getRoman(idx + 1)}`;

    if (isEditing) {
      return `
        <div class="timeline-item is-editing">
          <div class="field">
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
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveCount(${idx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    const answered = Boolean(item.answer.trim());
    // Escape first, then turn #[Exhibit …] citations into tags
    const description = esc(item.description).replace(
      /#\[([^\]]+)\]/g,
      (match, tag) => `<span class="exhibit-tag">${icon("tag")}${tag}</span>`
    );
    return `
      <div class="timeline-item">
        <div class="timeline-row">
          <div class="discovery-main">
            <div class="discovery-heading">
              <strong>${label}${item.title ? ` – ${esc(item.title)}` : ""}</strong>
              <span class="badge ${answered ? "badge-success" : ""}">${answered ? "Answered" : "Not yet answered"}</span>
            </div>
            <div class="discovery-text">${description}</div>
            ${answered ? `<div class="discovery-response"><strong>${isDefense ? "Your answer" : "Their answer"}:</strong> ${esc(item.answer)}</div>` : ""}
          </div>
          <span class="row-actions">
            <button type="button" class="btn-action btn-icon" onclick="moveCount(${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Move up">${icon("up", `Move ${label} up`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveCount(${idx}, 1)" ${idx === items.length - 1 ? "disabled" : ""} title="Move down">${icon("down", `Move ${label} down`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="editItem('counts', ${idx})" title="Edit">${icon("edit", `Edit ${label}`)}</button>
            <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveCount(${idx})" title="Delete">${icon("trash", `Delete ${label}`)}</button>
          </span>
        </div>
      </div>
    `;
  }).join("");

  html += `
    <div class="timeline-add-box discovery-add-box">
      <div class="field">
        <label class="field-label" for="new-count-title">New count: name</label>
        <input id="new-count-title" class="field-input" type="text" placeholder="e.g. Breach of contract" />
      </div>
      <div class="field discovery-field">
        <label class="field-label" for="new-count-description">What the count says, in plain words. Type # to cite an exhibit</label>
        <textarea id="new-count-description" class="field-input count-detail-input" rows="4" placeholder="e.g. Defendant failed to pay five invoices for work we completed…"></textarea>
      </div>
      <div class="field discovery-field">
        <label class="field-label" for="new-count-answer">${answerLabel} (optional)</label>
        <textarea id="new-count-answer" class="field-input" rows="2" placeholder="${esc(answerPlaceholder)}"></textarea>
      </div>
      <div class="exhibit-toolbar">
        <button type="button" class="btn btn-primary" onclick="addCount()">${icon("plus")} Add count</button>
      </div>
    </div>
  `;

  container.innerHTML = html;
  container.querySelectorAll(".count-detail-input").forEach(input => attachHashtagAutocomplete(input));
}
