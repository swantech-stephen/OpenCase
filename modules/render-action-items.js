// Function Module: renderActionItems
window.renderActionItems = function renderActionItems() {
  const actionListEl = document.getElementById("actionItemsList");
  if (!actionListEl) return;

  const items = getActionItems();

  if (caseData.exhibits.length === 0) {
    actionListEl.innerHTML = `<p class="notice-warning">No evidence yet. Add files in the Evidence panel to start building the case.</p>`;
    return;
  }
  if (items.length === 0) {
    actionListEl.innerHTML = `<p class="notice-success">All exhibits have a description.</p>`;
    return;
  }

  actionListEl.innerHTML = `
    <p class="notice-warning">${items.length} exhibit${items.length > 1 ? "s need" : " needs"} a description:</p>
    ${items.map(item => `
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
