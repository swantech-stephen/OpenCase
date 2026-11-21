// Function Module: setJurisdiction
// Switches the case to another jurisdiction. The court list differs per jurisdiction, so a court type the new
// jurisdiction does not have goes back to its default, and the circuit/district box is cleared when it is not used.
window.setJurisdiction = function setJurisdiction(id) {
  if (!caseData.caseInfo) caseData.caseInfo = {};
  const info = caseData.caseInfo;
  const jurisdiction = Jurisdictions.get(id);
  info.jurisdiction = jurisdiction.id;
  info.courtType = Jurisdictions.validCourtType(jurisdiction, info.courtType);
  if (!Jurisdictions.usesDistrict(jurisdiction)) info.courtDistrict = "";
  saveCaseState();
  renderCaseInfo();
}
