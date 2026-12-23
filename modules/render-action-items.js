// Function Module: renderActionItems
window.renderActionItems = function renderActionItems() {
  const actionListEl = document.getElementById("actionItemsList");
  if (!actionListEl) return;

  const items = getActionItems();
  const groups = items.filter(item => item.type === "DISCOVERY_UNANSWERED" || item.type === "DEEMED_ADMITTED");
  const exhibits = items.filter(item => item.type === "EXHIBIT_DESCRIPTION_MISSING");

  // Keep what was typed in an exhibit box when this section redraws because something else changed
  const typed = {};
  actionListEl.querySelectorAll("input[id^='action-input-']").forEach(input => { if (input.value) typed[input.id] = input.value; });

  let html = groups.length + (exhibits.length ? 1 : 0) > 1 ? `<div class="collapse-all-bar">${collapseAllButtonsHtml("action:")}</div>` : "";
  html += commentMentionsHtml();
  html += docketActionsHtml();
  html += groups.map(g => (g.type === "DEEMED_ADMITTED" ? deemedAdmittedGroupHtml(g) : actionGroupHtml(g))).join("");

  // A records matter has documents, not exhibits or evidence (#1379)
  const court = MatterType.isCourt(caseData);
  const allDescribed = court ? "All exhibits have a description." : "All documents have a description.";
  if (CaseDocs.exhibits(caseData).length === 0) {
    if (!groups.length) html += `<p class="notice-warning">${court ? "No evidence yet. Add files in the Evidence panel to start building the case." : "No documents yet. Add papers, photos or scans in the panel on the left."}</p>`;
  } else if (exhibits.length === 0) {
    html += groups.length
      ? `<p class="muted">${allDescribed}</p>`
      : `<p class="notice-success">${allDescribed}</p>`;
  } else {
    const missingId = "action:exhibit-descriptions";
    const missingOpen = collapseIsOpen(missingId, true);
    html += `
      <p class="notice-warning">${collapseButtonHtml(missingId, missingOpen, `${exhibits.length} ${court ? "exhibit" : "document"}${exhibits.length > 1 ? "s need" : " needs"} a description:`)}</p>
      <div ${collapseBodyAttrs(missingId, missingOpen)}>
      ${exhibits.map(item => `
        <div class="action-item-card">
          <strong>${esc(MatterType.docLabel(caseData, item.exhibitId))}</strong>${item.sourceFile ? ` <span class="muted">(${esc(item.sourceFile)})</span>` : ""}
          <div class="input-group">
            <label class="visually-hidden" for="action-input-${item.exhibitIndex}">Description for ${esc(MatterType.docLabel(caseData, item.exhibitId))}</label>
            <input type="text" class="field-input" id="action-input-${item.exhibitIndex}" placeholder="What is this document and why does it matter?" />
            <button type="button" class="btn" onclick="submitExhibitAction(${item.exhibitIndex})">Save</button>
          </div>
        </div>
      `).join("")}
      </div>
    `;
  }

  actionListEl.innerHTML = html;
  Object.entries(typed).forEach(([id, value]) => {
    const input = document.getElementById(id);
    if (input) input.value = value;
  });
}
