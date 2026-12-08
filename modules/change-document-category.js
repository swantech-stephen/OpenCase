// Function Module: changeDocumentCategory
/**
 * Moves a document between the evidence (exhibits), the other side's answer and discovery (issue #82). Every upload
 * starts as evidence, so this is how a file becomes the answer or a discovery document. The document keeps its
 * pages, original files and notes; it gets the new category's name (Exhibit N, Answer or Discovery N), and Bates
 * numbers, which only exhibits carry, are dropped. kind is "exhibit", "answer" or "discovery".
 */
window.changeDocumentCategory = async function changeDocumentCategory(kind, index) {
  const doc = kind === "exhibit" ? caseData.exhibits?.[index]
    : kind === "answer" ? caseData.answer
    : caseData.discoveryFiles?.[index];
  if (!doc) return;
  const oldLabel = kind === "answer" ? "the answer" : String(doc.id || "this document");

  const hasAnswer = Boolean(caseData.answer?.pages?.length);
  const options = DocumentList.CATEGORIES.filter(c => c.kind !== kind).map(c => ({
    value: c.kind,
    label: c.kind === "exhibit" ? "Evidence (a new exhibit)"
      : c.kind === "answer" ? (hasAnswer ? "The other side's answer (add its pages to the answer)" : "The other side's answer")
      : "Discovery"
  }));
  const target = await chooseDialog({
    title: `Move ${oldLabel}`,
    message: "Choose where this document belongs. Its pages, original files and notes move with it.",
    label: "Category",
    options,
    confirmLabel: "Move"
  });
  if (!target || target === kind) return;

  // Take it out of where it is now
  if (kind === "exhibit") {
    caseData.exhibits.splice(index, 1);
    reindexExhibits();
  } else if (kind === "answer") {
    delete caseData.answer;
  } else {
    caseData.discoveryFiles.splice(index, 1);
  }
  editingState = null;

  // Bates numbers belong to the exhibit sequence; the exhibit list numbers it again if it goes back there
  delete doc.batesStart;
  delete doc.batesEnd;
  const pages = Array.isArray(doc.pages) ? doc.pages : [];
  pages.forEach(page => { if (page) delete page.batesNumber; });

  let newLabel;
  if (target === "exhibit") {
    if (!Array.isArray(caseData.exhibits)) caseData.exhibits = [];
    caseData.exhibits.push(doc);
    reindexExhibits();
    newLabel = doc.id;
  } else if (target === "discovery") {
    if (!Array.isArray(caseData.discoveryFiles)) caseData.discoveryFiles = [];
    const taken = new Set(caseData.discoveryFiles.map(d => d && d.id));
    let n = caseData.discoveryFiles.length + 1;
    while (taken.has(`Discovery ${n}`)) n++;
    doc.id = `Discovery ${n}`;
    pages.forEach((page, i) => { if (page) page.pageLabel = `${doc.id}, Pg ${i + 1}`; });
    caseData.discoveryFiles.push(doc);
    newLabel = doc.id;
  } else {
    if (caseData.answer?.pages?.length) {
      caseData.answer.pages.push(...pages);
    } else {
      const { readAt, ...rest } = doc;
      caseData.answer = { ...rest, id: "Answer", pages };
    }
    caseData.answer.pages.forEach((page, i) => { if (page) page.pageLabel = `Answer, Pg ${i + 1}`; });
    newLabel = "Answer";
  }

  if (documentView.filter !== "all" && documentView.filter !== target) documentView.filter = "all";
  renderAllNow();
  notify(`Moved ${oldLabel} to ${target === "answer" ? "the answer" : newLabel}.`, "success");
  goToExhibitRef(newLabel);

  // An uploaded answer is read straight away (handle-files.js); do the same for one made here
  if (target === "answer") await autoReadAnswer();
}
