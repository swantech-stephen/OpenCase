// Function Module: attachPageToClerkDoc
/**
 * Adds an uploaded page to a clerk document: the PDF being read (window._currentPdfGroup), or a new document
 * for an image, Word or text file. Clerk documents are not exhibits, so nothing is analyzed or numbered here.
 */
window.attachPageToClerkDoc = function attachPageToClerkDoc(file, pagePayload) {
  if (!caseData.clerkDocs) caseData.clerkDocs = [];
  let doc = window._currentPdfGroup;
  if (!doc) {
    doc = {
      uid: ClerkDatesAI.newDocKey(),
      id: `Filed Doc ${caseData.clerkDocs.length + 1}`,
      name: file.name,
      dateAdded: new Date().toISOString(),
      userDescription: "",
      description: `Court Filing: ${file.name}`,
      pages: []
    };
    caseData.clerkDocs.push(doc);
  }
  if (!doc.pages) doc.pages = [];
  pagePayload.pageLabel = `${doc.id}, Pg ${doc.pages.length + 1}`;
  doc.pages.push(pagePayload);
  renderClerkDocs();
  saveCaseState();
}
