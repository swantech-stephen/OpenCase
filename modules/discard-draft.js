// Function Module: discardDraft
window.discardDraft = function discardDraft(type) {
  if (type === 'relief') {
    document.getElementById("relief-draft-container").style.display = "none";
    currentDrafts.relief = "";
  }
}
