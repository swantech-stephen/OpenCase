// Function Module: moveExhibitGroup
window.moveExhibitGroup = function moveExhibitGroup(exIndex, direction) {
  // Swaps it with the neighbouring exhibit and renumbers; false when out of bounds
  if (!CaseDocs.move(caseData, "exhibit", exIndex, direction)) return;
  renderExhibits();
}
