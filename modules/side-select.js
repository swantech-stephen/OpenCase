// Function Module: sideSelect
/** A labelled menu to pick Plaintiff's or Defendant's. `value` is the side to start on. */
window.sideSelect = function sideSelect(id, value, labelText) {
  const role = caseData.partyRole;
  const selected = PartySide.normalizeSide(value, PartySide.ourSide(role));
  const options = PartySide.SIDES
    .map(side => `<option value="${side}" ${side === selected ? "selected" : ""}>${esc(PartySide.label(side, role))}</option>`)
    .join("");
  return `
    <div class="field">
      <label class="field-label" for="${id}">${esc(labelText)}</label>
      <select id="${id}" class="field-input">${options}</select>
    </div>
  `;
}
