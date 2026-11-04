// Function Module: openDraft
window.openDraft = function openDraft(id) {
  const draft = (caseData.drafts || []).find(d => d.id === id);
  const dialog = document.getElementById("pleadingModal");
  const paper = document.getElementById("pleadingPaper");
  if (!draft || !dialog || !paper) return;

  flushActiveDraft();
  activeDraftId = id;
  paper.innerHTML = sanitizeHTML(draft.html);
  draft.html = paper.innerHTML; // normalized form, so opening alone doesn't count as an edit
  injectPleadingToolbar(paper);
  paper.oninput = () => flushActiveDraft();
  document.getElementById("pleadingTitle").textContent = draft.title;

  if (!dialog.open) dialog.showModal();
  dialog.querySelector(".editor-body").scrollTop = 0;
}
