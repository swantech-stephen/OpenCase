// Function Module: getDocumentContext
window.getDocumentContext = function getDocumentContext() {
  const info = caseData.caseInfo || {};
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";
  const plaintiff = (info.plaintiff || "").trim();
  const defendant = (info.defendant || "").trim();

  // "Cobb County" / "cobb" -> "Cobb" (as typed) and "COBB" (for captions)
  const countyName = (info.county || "").trim().replace(/\s+county$/i, "").trim();

  return {
    info,
    isDefense,
    plaintiff,
    defendant,
    countyName,
    county: countyName.toUpperCase(),
    court: (info.courtType || "Superior Court").toUpperCase(),
    caseNo: (info.caseNumber || "").trim(),
    represented: info.filingParty === FILING_PARTY.REPRESENTED,
    activeParty: isDefense ? defendant : plaintiff,
    opposingParty: isDefense ? plaintiff : defendant,
    activeRole: isDefense ? "Defendant" : "Plaintiff",
    opposingRole: isDefense ? "Plaintiff" : "Defendant"
  };
}
