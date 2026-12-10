// Function Module: printActiveDraft
window.printActiveDraft = async function printActiveDraft() {
  flushActiveDraft();
  if (!(await citationExportGate(document.getElementById("pleadingPaper")))) return;
  exportPleadingToPDF(document.getElementById("pleadingPaper"));
}
