// Function Module: flushActiveDraft
window.flushActiveDraft = function flushActiveDraft() {
  const paper = document.getElementById("pleadingPaper");
  const draft = (caseData.drafts || []).find(d => d.id === activeDraftId);
  if (!draft || !paper || draft.html === paper.innerHTML) return;

  draft.html = paper.innerHTML;
  draft.updatedAt = new Date().toISOString();
  saveCaseState();
}
