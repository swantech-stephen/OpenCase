// Function Module: actionItemRowHtml
window.actionItemRowHtml = function actionItemRowHtml(group, item) {
  const dueClass = item.urgency === "overdue" ? "is-overdue" : item.urgency === "soon" ? "is-soon" : "";
  return `
    <li class="action-row">
      <div class="action-row-main">
        <strong>${esc(item.label)}</strong>
        ${item.dueOn ? `<span class="action-due ${dueClass}">${esc(actionDueText(item))}</span>` : ""}
        ${item.text ? `<div class="action-row-text">${esc(item.text)}</div>` : ""}
      </div>
      <button type="button" class="btn-action" onclick="goToActionItem('${group.kind}', ${item.index})">Go to item</button>
    </li>
  `;
}
