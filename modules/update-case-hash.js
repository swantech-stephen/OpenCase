// Function Module: updateCaseHash
// Recomputes caseData.caseHash (see case-hash.js) and shows it under the matter title in the app bar
window.updateCaseHash = function updateCaseHash() {
  CaseHash.update(caseData);
  const el = document.getElementById("matterHash");
  if (el) {
    const hash = caseData.caseHash || "";
    el.textContent = hash ? `#${CaseHash.format(hash)}` : "";
    el.title = hash
      ? `Case hash ${hash}: changes with every edit and is saved in the exported case file`
      : "";
  }
}
