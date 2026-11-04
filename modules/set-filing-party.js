// Function Module: setFilingParty
window.setFilingParty = function setFilingParty(value) {
  updateCaseInfoField("filingParty", value);
  renderCaseInfo();
}
