// Function Module: changeDocumentCategory
/**
 * Changes a document's standard tag: evidence (an exhibit), the other side's answer, or discovery (issue #82). Every
 * upload starts as evidence, so this is how a file becomes the answer or a discovery document. The document keeps
 * its pages, original files, notes and custom tags; see CaseDocs.setKind in case-documents.js for the details.
 * kind is the document's current kind ("exhibit", "answer" or "discovery") and index its place among those.
 */
window.changeDocumentCategory = async function changeDocumentCategory(kind, index) {
  const doc = CaseDocs.ofKind(caseData, kind)[index];
  if (!doc) return;
  const single = k => k === "answer" || k === "complaint";
  const oldLabel = single(kind) ? `the ${kind}` : String(doc.id || "this document");

  const hasAnswer = Boolean(CaseDocs.answer(caseData)?.pages?.length);
  const options = DocumentList.CATEGORIES.filter(c => c.kind !== kind).map(c => ({
    value: c.kind,
    label: c.kind === "exhibit" ? "Evidence (a new exhibit)"
      : c.kind === "answer" ? (hasAnswer ? "The other side's answer (add its pages to the answer)" : "The other side's answer")
      : c.kind === "complaint" ? (CaseDocs.complaint(caseData)?.pages?.length ? "The complaint (add its pages to the complaint)" : "The complaint")
      : "Discovery"
  }));
  const target = await chooseDialog({
    title: `Change the category of ${oldLabel}`,
    message: "Its pages, original files, notes and tags stay with it.",
    label: "Category",
    options,
    confirmLabel: "Move"
  });
  if (!target || target === kind) return;

  editingState = null;
  checkpointCase(`moving ${doc.id || "a document"} to ${single(target) ? `the ${target}` : target}`);
  const holder = CaseDocs.setKind(caseData, doc, target);
  const newLabel = holder.id;

  // Make sure the list shows it, then take the user to it
  if (documentView.filter !== "all" && !DocumentList.matches({ kind: target, tags: CaseDocs.customTags(holder) }, documentView.filter)) {
    documentView.filter = "all";
  }
  renderAllNow();
  notify(`Moved ${oldLabel} to ${single(target) ? `the ${target}` : newLabel}.`, "success");
  goToExhibitRef(newLabel);

  // An uploaded answer is read straight away (handle-files.js); do the same for one made here
  if (target === "answer") await autoReadAnswer();
}
