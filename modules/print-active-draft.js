// Function Module: printActiveDraft
window.printActiveDraft = async function printActiveDraft() {
  flushActiveDraft();
  if (!(await libraryMarksGate(document.getElementById("pleadingPaper")))) return;
  if (!(await factChangesGate())) return;
  if (!(await sealingGate(document.getElementById("pleadingPaper")))) return;
  if (!(await citationExportGate(document.getElementById("pleadingPaper")))) return;
  exportPleadingToPDF(document.getElementById("pleadingPaper"));
}
