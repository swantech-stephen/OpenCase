// Function Module: movePageToAnotherExhibit
window.movePageToAnotherExhibit = async function movePageToAnotherExhibit(sourceExIdx, pageIdx) {
  const exhibits = CaseDocs.exhibits(caseData);
  const sourceGroup = exhibits[sourceExIdx];
  if (!sourceGroup) return;
  const pageToMove = sourceGroup.pages[pageIdx];

  // Every other exhibit is a possible destination
  const options = exhibits
    .map((ex, idx) => ({ value: String(idx), label: `${ex.id} (${(ex.pages || []).length} page${(ex.pages || []).length === 1 ? "" : "s"})${ex.userDescription ? `: ${ex.userDescription}` : ""}` }))
    .filter(opt => Number(opt.value) !== sourceExIdx);

  if (options.length === 0) {
    notify("There's no other exhibit to move this page to. Add another exhibit first.", "error");
    return;
  }

  const selection = await chooseDialog({
    title: `Move ${pageToMove.pageLabel || `page ${pageIdx + 1}`}`,
    label: "Move to",
    options,
    confirmLabel: "Move page"
  });
  if (selection === null) return; // User cancelled

  const targetExIdx = Number(selection);

  // Perform the transfer
  const targetGroup = exhibits[targetExIdx];
  
  // Remove page from source
  sourceGroup.pages.splice(pageIdx, 1);
  
  // Add page to target
  targetGroup.pages.push(pageToMove);

  // If source exhibit is now empty, remove the empty container
  if (sourceGroup.pages.length === 0) {
    CaseDocs.remove(caseData, sourceGroup);
  }

  // Update indexes, save state, and refresh UI
  reindexExhibits();
   
  renderAll();

  logAI("Page Moved", `Moved page from ${sourceGroup.id} to ${targetGroup.id}.`);
}
