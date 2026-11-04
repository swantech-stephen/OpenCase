// Function Module: updateCaseInfoField
window.updateCaseInfoField = function updateCaseInfoField(field, value) {
  if (!caseData.caseInfo) caseData.caseInfo = {};
  caseData.caseInfo[field] = value.trim();
  if (field === "plaintiff" || field === "defendant") renderMatterHeader();
  saveCaseState();
}
