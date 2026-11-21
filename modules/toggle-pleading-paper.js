// Function Module: togglePleadingPaper
/** Turns the 28-line numbered pleading paper on or off for the document in the editor (it applies when printing). */
window.togglePleadingPaper = function togglePleadingPaper(paperContainer) {
  const doc = paperContainer?.firstElementChild;
  if (!doc) return;
  if (doc.hasAttribute(PleadingPaperLayout.ATTRIBUTE)) doc.removeAttribute(PleadingPaperLayout.ATTRIBUTE);
  else doc.setAttribute(PleadingPaperLayout.ATTRIBUTE, String(PleadingPaperLayout.LINES));
  syncPleadingPaperToggle(paperContainer);
  paperContainer.dispatchEvent(new Event("input", { bubbles: true }));
}
