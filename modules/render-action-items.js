// Function Module: renderActionItems
window.renderActionItems = function renderActionItems() {
  const actionListEl = document.getElementById("actionItemsList");
  if (!actionListEl) return;

  const items = getActionItems();
  const groups = items.filter(item => item.type === "DISCOVERY_UNANSWERED");
  const exhibits = items.filter(item => item.type === "EXHIBIT_DESCRIPTION_MISSING");

  // Keep what was typed in an exhibit box when this section redraws because something else changed
  const typed = {};
  actionListEl.querySelectorAll("input[id^='action-input-']").forEach(input => { if (input.value) typed[input.id] = input.value; });

  let html = groups.map(actionGroupHtml).join("");

  if (caseData.exhibits.length === 0) {
    if (!groups.length) html += `<p class="notice-warning">No evidence yet. Add files in the Evidence panel to start building the case.</p>`;
  } else if (exhibits.length === 0) {
    html += groups.length
      ? `<p class="muted">All exhibits have a description.</p>`
      : `<p class="notice-success">All exhibits have a description.</p>`;
  } else {
    html += `
      <p class="notice-warning">${exhibits.length} exhibit${exhibits.length > 1 ? "s need" : " needs"} a description:</p>
      ${exhibits.map(item => `
        <div class="action-item-card">
          <strong>${esc(item.exhibitId)}</strong>${item.sourceFile ? ` <span class="muted">(${esc(item.sourceFile)})</span>` : ""}
          <div class="input-group">
            <label class="visually-hidden" for="action-input-${item.exhibitIndex}">Description for ${esc(item.exhibitId)}</label>
            <input type="text" class="field-input" id="action-input-${item.exhibitIndex}" placeholder="What is this document and why does it matter?" />
            <button type="button" class="btn" onclick="submitExhibitAction(${item.exhibitIndex})">Save</button>
          </div>
        </div>
      `).join("")}
    `;
  }

  actionListEl.innerHTML = html;
  Object.entries(typed).forEach(([id, value]) => {
    const input = document.getElementById(id);
    if (input) input.value = value;
  });
}
