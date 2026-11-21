// Function Module: precedentLibrary (saved case law on the case: caseData.precedents)
window.listPrecedents = function listPrecedents() {
  return Array.isArray(caseData.precedents) ? caseData.precedents : [];
};

window.isPrecedentSaved = function isPrecedentSaved(id) {
  return listPrecedents().some(p => p.id === id);
};

/** Saves a search result exactly as the API returned it. Returns false if it was already saved. */
window.savePrecedent = function savePrecedent(result) {
  if (!result || !result.id || isPrecedentSaved(result.id)) return false;
  if (!Array.isArray(caseData.precedents)) caseData.precedents = [];
  caseData.precedents.push({ ...result, savedAt: new Date().toISOString() });
  saveCaseState();
  return true;
};

window.removePrecedent = function removePrecedent(id) {
  caseData.precedents = listPrecedents().filter(p => p.id !== id);
  saveCaseState();
};
