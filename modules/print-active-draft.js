// Function Module: printActiveDraft
window.printActiveDraft = function printActiveDraft() {
  flushActiveDraft();
  exportPleadingToPDF(document.getElementById("pleadingPaper"));
}
