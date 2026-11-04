// Function Module: confirmDeleteDraft
window.confirmDeleteDraft = async function confirmDeleteDraft(id) {
  const draft = (caseData.drafts || []).find(d => d.id === id);
  if (!draft) return;
  const confirmed = await confirmDialog({
    title: "Delete this document?",
    message: `"${draft.title}" will be removed from this case.`,
    confirmLabel: "Delete document",
    danger: true
  });
  if (!confirmed) return;
  caseData.drafts = caseData.drafts.filter(d => d.id !== id);
  renderDrafts();
  saveCaseState();
}
