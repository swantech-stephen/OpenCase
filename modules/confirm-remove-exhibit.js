// Function Module: confirmRemoveExhibit
window.confirmRemoveExhibit = async function confirmRemoveExhibit(exIndex) {
  const ex = CaseDocs.exhibits(caseData)[exIndex];
  if (!ex) return;
  const confirmed = await confirmDialog({
    title: `Delete ${ex.id}?`,
    message: `This removes ${ex.id} and its ${(ex.pages || []).length} page(s) from the case. Later exhibits are renumbered.`,
    confirmLabel: "Delete exhibit",
    danger: true
  });
  if (confirmed) removeItem('exhibits', exIndex);
}
