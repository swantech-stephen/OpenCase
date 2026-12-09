// Function Module: deemedAdmittedGroupHtml, treatAsDeemedAdmitted (issue #122)
// Our requests for admission the other side let pass without answering are deemed admitted
// (O.C.G.A. § 9-11-36(a)(2)). The card lists them; "Treat as admitted" records each as Admitted, so it counts as an
// established fact in the chronology and on the case board.

window.deemedAdmittedGroupHtml = function deemedAdmittedGroupHtml(group) {
  const sectionId = "action:deemed";
  const open = collapseIsOpen(sectionId, true);
  return `
    <div class="action-item-card action-group is-deemed" data-action-kind="deemed">
      <div class="action-group-summary">
        ${collapseButtonHtml(sectionId, open, `<strong>${esc(group.title)}</strong>`)}
        <span class="action-badges"><span class="badge badge-success">${group.count} in your favor</span></span>
      </div>
      <div ${collapseBodyAttrs(sectionId, open)}>
        <p class="action-note">The other side served no answer or objection in time, so ${group.count === 1 ? "this request is" : "these requests are"} deemed admitted. Check nothing was served late or by mail, then treat ${group.count === 1 ? "it" : "them"} as admitted: ${group.count === 1 ? "it becomes an established fact" : "they become established facts"} you can rely on in a motion for summary judgment or the pretrial order.</p>
        <ul class="action-list">
          ${group.items.map(item => `
            <li class="action-row">
              <div class="action-row-main">
                <strong>${esc(item.label)}</strong>
                <span class="action-due is-overdue">No response by ${esc(actionDueDate(item.dueOn))}</span>
                ${item.text ? `<div class="action-row-text">${esc(item.text)}</div>` : ""}
              </div>
              <button type="button" class="btn-action" onclick="treatAsDeemedAdmitted([${item.index}])">Treat as admitted</button>
              <button type="button" class="btn-action" onclick="goToActionItem('timeline', ${item.index})">Go to item</button>
            </li>`).join("")}
        </ul>
      </div>
      ${group.count > 1 ? `<div class="action-group-footer"><button type="button" class="btn" onclick="treatAsDeemedAdmitted([${group.items.map(i => i.index).join(",")}])">Treat all ${group.count} as admitted</button></div>` : ""}
    </div>`;
};

window.treatAsDeemedAdmitted = function treatAsDeemedAdmitted(indexes) {
  const group = ActionItems.deemedAdmissions(caseData);
  if (!group) return;
  let done = 0;
  indexes.forEach(index => {
    const entry = group.items.find(i => i.index === index);
    const item = caseData.timeline[index];
    if (!entry || !item) return;
    item.status = "Admitted";
    item.response = ActionItems.deemedResponse(entry.dueOn);
    item.deemedAdmitted = entry.dueOn;
    done++;
  });
  if (!done) return;
  saveCaseState();
  renderAll();
  notify(`${done} request${done === 1 ? "" : "s"} for admission recorded as deemed admitted.`, "success");
};
