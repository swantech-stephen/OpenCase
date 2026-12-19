// Function Module: the case's jurisdiction id, for the many drafts and checks that only need "GA", "US", a state
// code and so on. One copy here instead of a helper in each feature (lawId, lawGaUs, lawPartyOpts, ...).

/** The case's jurisdiction id as saved ("GA", "US", "CA" ...), upper-cased; "US" when none is set */
window.lawId = function lawId() {
  const raw = String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "").trim();
  if (!raw) return "US";
  const j = Jurisdictions.find(raw);
  return j ? j.id : raw;
};

/** The jurisdiction id from the document context (Georgia when none is set, as captions use) */
window.docLawId = function docLawId() {
  const j = getDocumentContext().jurisdiction;
  return (j && j.id) || "US";
};

/** "GA" for a Georgia case, otherwise "US": for features with Georgia rules and a federal default */
window.lawGaUs = function lawGaUs() {
  return docLawId() === "GA" ? "GA" : "US";
};

/** { law, party } that many features' draft and review functions take */
window.lawPartyOpts = function lawPartyOpts() {
  return { law: lawId(), party: getDocumentContext().activeRole || "Plaintiff" };
};
/** lawPartyOpts plus the filer's name, for drafts that sign or name the filer */
window.lawPartyNameOpts = function lawPartyNameOpts() { return { ...lawPartyOpts(), name: getDocumentContext().activeParty || "[Name]" }; };
