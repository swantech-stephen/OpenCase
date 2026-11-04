// Function Module: saveReliefText
window.saveReliefText = function saveReliefText() {
  const val = document.getElementById("edit-relief-val")?.value || "";
  // Split into lines if non-empty, otherwise keep string
  caseData.relief = val.includes("\n")
    ? val.split("\n").filter(line => line.trim().length > 0)
    : val;
  renderMatterHeader();
  saveCaseState();
}
