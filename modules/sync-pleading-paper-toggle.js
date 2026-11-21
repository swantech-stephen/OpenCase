// Function Module: syncPleadingPaperToggle
/** Keeps the editor toolbar button's label in step with the open document */
window.syncPleadingPaperToggle = function syncPleadingPaperToggle(paperContainer) {
  const button = document.getElementById("pleadingPaperToggle");
  if (!button) return;
  const on = Boolean(paperContainer?.firstElementChild?.hasAttribute(PleadingPaperLayout.ATTRIBUTE));
  button.textContent = on ? "28-line paper: On" : "28-line paper: Off";
  button.setAttribute("aria-pressed", String(on));
}
