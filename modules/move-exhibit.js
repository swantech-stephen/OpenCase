// Function Module: moveExhibit
window.moveExhibit = function moveExhibit(index, direction) {
  const newIndex = index + direction;

  // Swaps it with the neighbouring exhibit and renumbers (Exhibit 1, Exhibit 2, ...); false when out of bounds
  if (!CaseDocs.move(caseData, "exhibit", index, direction)) return;

  // Save state and re-render UI
   
  renderAll();
  logAI("Exhibits Reordered", `Moved exhibit to position ${newIndex + 1}.`);
}
