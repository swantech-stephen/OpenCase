// Function Module: actionGroupHtml
/** One card for a kind of discovery the other side served that we have not responded to, with its items inside */
window.actionGroupHtml = function actionGroupHtml(group) {
  const sectionId = "action:" + group.kind;
  const open = collapseIsOpen(sectionId, group.count <= 3);
  const canDraft = Boolean(group.draftKind) && typeof window.draftDiscoveryResponses === "function";

  const badges = [];
  if (group.overdue) badges.push(`<span class="badge badge-danger">${group.overdue} overdue</span>`);
  if (group.dueSoon) badges.push(`<span class="badge badge-warning">${group.dueSoon} due within ${ActionItems.DUE_SOON_DAYS} days</span>`);
  if (!group.overdue && !group.dueSoon && group.dueOn) badges.push(`<span class="badge">First due ${esc(actionDueDate(group.dueOn))}</span>`);

  // Their requests for admission are deemed admitted if we let the day pass (O.C.G.A. § 9-11-36(a)(2), issue #122)
  const warning = group.deemedAdmittedRisk
    ? `<p class="action-warning" role="alert">${group.overdue === 1 ? "A request for admission is" : "Requests for admission are"} past due and may already be deemed admitted (O.C.G.A. § 9-11-36(a)(2)). Serve responses now and ask the court to let you withdraw the admission (§ 9-11-36(b)). <button type="button" class="btn btn-small" onclick="openDeemedAdmissions()">Answer them and draft the motion</button></p>`
    : group.kind === "timeline" && group.deemedOn
      ? `<p class="action-warning${group.dueSoon ? "" : " is-calm"}">Unanswered requests for admission are deemed admitted. The first is deemed admitted on <strong>${esc(actionDueDate(group.deemedOn))}</strong> unless you serve an answer or objection by then (O.C.G.A. § 9-11-36(a)(2)).</p>`
      : "";

  return `
    <div class="action-item-card action-group${group.overdue ? " is-overdue" : ""}" data-action-kind="${esc(group.kind)}">
      <div class="action-group-summary">
        ${collapseButtonHtml(sectionId, open, `<strong>${esc(group.title)}</strong>`)}
        <span class="action-badges">${badges.join("")}</span>
      </div>
      <div ${collapseBodyAttrs(sectionId, open)}>
        ${warning}
        <ul class="action-list">
          ${group.items.map(item => actionItemRowHtml(group, item)).join("")}
        </ul>
      </div>
      ${canDraft ? `<div class="action-group-footer"><button type="button" class="btn" onclick="draftDiscoveryResponses('${group.draftKind}')">Draft our responses</button></div>` : ""}
    </div>
  `;
}
