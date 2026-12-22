// Function Module: the case as JSON text, and Export case file.
// A case with a few hundred scanned pages is over 100 MB of text. It used to be pretty-printed, percent-encoded into
// a data: address and read back through fetch() before it was saved to the cloud or downloaded, which took most of
// a cloud save's time and three more copies of the case in memory. Now the text is made once.

/** The case as JSON text, with open edits and the case hash in it. `pretty` indents it for a file a person may read. */
window.caseJsonText = function caseJsonText(pretty = false) {
  // Make sure edits in an open document are in caseData before exporting
  flushActiveDraft();
  // The exported file carries the case hash for its exact contents (issue #79)
  updateCaseHash();
  return JSON.stringify(caseData, null, pretty ? 2 : 0);
};

/** Export case file: downloads the case as JSON. exportCaseJSON(true) returns it as a data: address instead (older callers). */
window.exportCaseJSON = function exportCaseJSON(cloud = false) {
  const text = caseJsonText(true);
  if (cloud === true) return "data:text/json;charset=utf-8," + encodeURIComponent(text);

  // A Blob address has no size limit of its own; a data: address stops working at a few MB in some browsers
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const downloadAnchor = document.createElement("a");
  downloadAnchor.setAttribute("href", url);
  downloadAnchor.setAttribute("download", `case_backup_${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};
