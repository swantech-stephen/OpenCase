// Function Module: confirmRemoveAnswer
window.confirmRemoveAnswer = async function confirmRemoveAnswer() {
  if (!caseData.answer) return;
  const confirmed = await confirmDialog({
    title: "Delete the answer?",
    message: "All of its pages will be removed from this case.",
    confirmLabel: "Delete answer",
    danger: true
  });
  if (!confirmed) return;
  delete caseData.answer;
  if (editingState?.category === 'answer') editingState = null;
  renderAll();
}
