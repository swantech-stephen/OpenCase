// Function Module: acceptDraft
window.acceptDraft = function acceptDraft(field) {
  if (!currentDrafts[field]) return;

  // Update caseData field
  caseData[field] = currentDrafts[field];
  
  // Save and re-render app state
   
  renderAll();
}
