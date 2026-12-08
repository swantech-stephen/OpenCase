// Function Module: saveAnswerDetails
window.saveAnswerDetails = function saveAnswerDetails() {
  const answer = CaseDocs.answer(caseData);
  if (answer) {
    answer.userDescription = document.getElementById("edit-ans-userDesc")?.value.trim() || "";
    answer.attorneyDescription = document.getElementById("edit-ans-attdesc")?.value.trim() || "";
    answer.description = document.getElementById("edit-ans-desc")?.value.trim() || "";
  }
  editingState = null;
  renderAll();
}
