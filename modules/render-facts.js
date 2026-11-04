// Function Module: renderFacts
window.renderFacts = function renderFacts() {
  document.getElementById("factsList").innerHTML = caseData.facts.map((f, idx) => {
    const isEditing = editingState?.category === 'facts' && editingState?.index === idx;

    if (isEditing) {
      return `
        <li style="margin-bottom: 6px; list-style: none;">
          <div style="display: flex; gap: 6px; width: 100%;">
            <input id="edit-fact-val" type="text" value="${f.replace(/"/g, '&quot;')}" style="flex:1; background:var(--surface-2); color:var(--text); border:1px solid var(--border-strong); border-radius:4px; padding:4px;" />
            <button class="btn-action" onclick="saveInlineEdit('facts', ${idx})">💾</button>
            <button class="btn-action btn-danger" onclick="cancelInlineEdit()">❌</button>
          </div>
        </li>
      `;
    }

    return `
      <li style="margin-bottom: 6px;">
        <span>${f}</span>
        <span class="action-btns" style="margin-left: 8px;">
          <button class="btn-action" onclick="editItem('facts', ${idx})">✏️</button>
          <button class="btn-action btn-danger" onclick="removeItem('facts', ${idx})">🗑️</button>
        </span>
      </li>
    `;
  }).join("");
}
