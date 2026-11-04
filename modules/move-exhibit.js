// Function Module: moveExhibit
window.moveExhibit = function moveExhibit(index, direction) {
  const newIndex = index + direction;

  // Prevent moving out of array bounds
  if (newIndex < 0 || newIndex >= caseData.exhibits.length) return;

  // Swap exhibit elements
  const temp = caseData.exhibits[index];
  caseData.exhibits[index] = caseData.exhibits[newIndex];
  caseData.exhibits[newIndex] = temp;

  // Re-index exhibit IDs (Exhibit 1, Exhibit 2, etc.)
  reindexExhibits();

  // Save state and re-render UI
   
  renderAll();
  logAI("Exhibits Reordered", `Moved exhibit to position ${newIndex + 1}.`);
}
