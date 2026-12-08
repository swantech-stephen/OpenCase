// Function Module: confirmRemoveAnswer
window.confirmRemoveAnswer = async function confirmRemoveAnswer() {
  if (!CaseDocs.answer(caseData)) return;
  const confirmed = await confirmDialog({
    title: "Delete the answer?",
    message: "All of its pages will be removed from this case.",
    confirmLabel: "Delete answer",
    danger: true
  });
  if (!confirmed) return;
  CaseDocs.remove(caseData, CaseDocs.answer(caseData));
  if (editingState?.category === 'answer') editingState = null;
  renderAll();
}
