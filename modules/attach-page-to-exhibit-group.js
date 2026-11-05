// Function Module: attachPageToExhibitGroup
window.attachPageToExhibitGroup = async function attachPageToExhibitGroup(file, pagePayload, mode = 'exhibits') {
  linkPageToOriginal(file, pagePayload);
  if (mode === 'answer') {
    attachPageToAnswer(file, pagePayload);
    return;
  }
  if (mode === 'clerk') {
    attachPageToClerkDoc(file, pagePayload);
    return;
  }

  let targetExhibit;

  // Option A: Append to target exhibit if its "Page" button was clicked
  if (targetAppendExhibitIndex !== null && caseData.exhibits[targetAppendExhibitIndex]) {
    targetExhibit = caseData.exhibits[targetAppendExhibitIndex];
    // CLEAR IT IMMEDIATELY so future Drag-and-Drops don't append to this index
    targetAppendExhibitIndex = null; 
  } 
  // Option B: Multi-page PDF group tracking
  else if (window._currentPdfGroup) {
    targetExhibit = window._currentPdfGroup;
  } 
  // Option C: Create a brand new exhibit group
  else {
    targetExhibit = {
      id: `Exhibit ${caseData.exhibits.length + 1}`,
      userDescription: "",
      description: `Imported document: ${file.name}`,
      relevance: "Pending AI analysis...",
      pages: []
    };
    caseData.exhibits.push(targetExhibit);
  }

  // Ensure pages array exists
  if (!targetExhibit.pages) targetExhibit.pages = [];
  addMetadataToExhibit(targetExhibit, file);

  // Re-calculate page label based on position
  pagePayload.pageLabel = `${targetExhibit.id}, Pg ${targetExhibit.pages.length + 1}`;
  targetExhibit.pages.push(pagePayload);

  reindexExhibits();
   
  renderAll();

  // Trigger optional AI processing (skipped when no model is connected, instead of logging a failure per file)
  if (aiAvailable && typeof analyzeAndStoreExhibit === "function") {
    const exIdx = caseData.exhibits.indexOf(targetExhibit);
    await analyzeAndStoreExhibit(targetExhibit, exIdx);
  }
}
