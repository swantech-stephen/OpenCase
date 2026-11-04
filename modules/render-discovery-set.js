// Function Module: renderDiscoverySet
window.renderDiscoverySet = function renderDiscoverySet(kind) {
  const set = DISCOVERY_SETS[kind];
  const container = document.getElementById(set.containerId);
  if (!container) return;

  const items = caseData[kind] || [];
  let html = `
    <div class="section-header">
      <span class="muted">${items.length ? `${items.length} ${items.length === 1 ? set.noun : set.plural}, ${items.filter(i => i.response.trim()).length} answered` : `No ${set.plural} yet.`}</span>
      <span class="row-actions">
        ${items.length ? "" : `<button type="button" class="btn" onclick="addStandardDiscoveryItems('${kind}')">${icon("plus")} Add standard ${set.plural}</button>`}
        <button type="button" class="btn" onclick="draftDiscoveryWithAI('${kind}')" title="Propose ${esc(set.plural)} from the counts, timeline and exhibits, for you to review">${icon("plus")} AI draft</button>
        <button type="button" class="btn" onclick="DISCOVERY_SETS.${kind}.generate()">${icon("file")} Create document</button>
      </span>
    </div>
  `;

  html += items.map((item, idx) => {
    const isEditing = editingState?.category === kind && editingState?.index === idx;
    const number = `${set.itemLabel} No. ${idx + 1}`;

    if (isEditing) {
      return `
        <div class="timeline-item is-editing">
          <div class="field">
            <label class="field-label" for="edit-dsc-text">${number}: ${esc(set.textLabel)}</label>
            <textarea id="edit-dsc-text" class="field-input" rows="3">${esc(item.text)}</textarea>
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-dsc-response">Their response</label>
            <textarea id="edit-dsc-response" class="field-input" rows="3" placeholder="Leave blank until they answer">${esc(item.response)}</textarea>
          </div>
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveDiscoveryItem('${kind}', ${idx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    const answered = Boolean(item.response.trim());
    return `
      <div class="timeline-item">
        <div class="timeline-row">
          <div class="discovery-main">
            <div class="discovery-heading">
              <strong>${number}</strong>
              <span class="badge ${answered ? "badge-success" : ""}">${answered ? "Answered" : "Not yet answered"}</span>
            </div>
            <div class="discovery-text">${esc(item.text)}</div>
            ${answered ? `<div class="discovery-response"><strong>Response:</strong> ${esc(item.response)}</div>` : ""}
          </div>
          <span class="row-actions">
            <button type="button" class="btn-action btn-icon" onclick="moveDiscoveryItem('${kind}', ${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Move up">${icon("up", `Move ${number} up`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveDiscoveryItem('${kind}', ${idx}, 1)" ${idx === items.length - 1 ? "disabled" : ""} title="Move down">${icon("down", `Move ${number} down`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="editItem('${kind}', ${idx})" title="Edit">${icon("edit", `Edit ${number}`)}</button>
            <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveDiscoveryItem('${kind}', ${idx})" title="Delete">${icon("trash", `Delete ${number}`)}</button>
          </span>
        </div>
      </div>
    `;
  }).join("");

  html += `
    <div class="timeline-add-box discovery-add-box">
      <div class="field">
        <label class="field-label" for="new-dsc-${kind}">New ${esc(set.noun)}: ${esc(set.textLabel.toLowerCase())}</label>
        <textarea id="new-dsc-${kind}" class="field-input" rows="2" placeholder="${esc(set.textPlaceholder)}"></textarea>
      </div>
      <div class="exhibit-toolbar">
        <button type="button" class="btn btn-primary" onclick="addDiscoveryItem('${kind}')">${icon("plus")} Add ${esc(set.noun)}</button>
      </div>
    </div>
  `;

  container.innerHTML = html;
}
