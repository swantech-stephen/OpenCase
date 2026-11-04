// Function Module: caseField
window.caseField = function caseField(field, label, { type = "text", placeholder = "", multiline = false } = {}) {
  const value = caseData.caseInfo?.[field] || "";
  const id = `info-${field}`;
  const input = multiline
    ? `<textarea id="${id}" class="field-input" rows="2" placeholder="${esc(placeholder)}" oninput="updateCaseInfoField('${field}', this.value)">${esc(value)}</textarea>`
    : `<input id="${id}" type="${type}" class="field-input" value="${esc(value)}" placeholder="${esc(placeholder)}" oninput="updateCaseInfoField('${field}', this.value)" />`;
  return `<div class="field"><label class="field-label" for="${id}">${esc(label)}</label>${input}</div>`;
}
