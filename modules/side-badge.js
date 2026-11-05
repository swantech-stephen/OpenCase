// Function Module: sideBadge
/** Label for the side that served or asserted an item: "Plaintiff's (ours)" or "Defendant's (the other side's)" */
window.sideBadge = function sideBadge(item) {
  const role = caseData.partyRole;
  const side = PartySide.sideOf(item, role);
  const ours = PartySide.isOurs(item, role);
  const title = ours ? "Our side served or asserted this" : "The other side served or asserted this";
  return `<span class="badge side-badge ${ours ? "side-ours" : "side-theirs"}" title="${esc(title)}">${esc(PartySide.label(side, role))}</span>`;
}
