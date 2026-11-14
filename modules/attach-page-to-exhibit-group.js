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

  // A discovery document's "Page" button was clicked: every page of every file picked joins that document
  // (handleFiles clears the target once the batch is done)
  if (mode === 'discovery' && targetAppendDiscoveryIndex !== null && caseData.discoveryFiles?.[targetAppendDiscoveryIndex]) {
    targetExhibit = caseData.discoveryFiles[targetAppendDiscoveryIndex];
  }
  // Option A: Append to target exhibit if its "Page" button was clicked. The target stays set for the whole
  // batch, so every page of a multi-page PDF joins the exhibit; handleFiles clears it when the batch is done,
  // and a drop or a cancelled file picker clears it too.
  else if (mode !== 'discovery' && targetAppendExhibitIndex !== null && caseData.exhibits[targetAppendExhibitIndex]) {
    targetExhibit = caseData.exhibits[targetAppendExhibitIndex];
  }
  // Option B: Multi-page PDF group tracking
  else if (window._currentPdfGroup) {
    targetExhibit = window._currentPdfGroup;
  } 
  // Option C: A Word, text or image file dropped on the discovery zone is a new discovery document
  // (it used to be filed as an exhibit, so only PDFs could be ingested)
  else if (mode === 'discovery') {
    if (!caseData.discoveryFiles) caseData.discoveryFiles = [];
    targetExhibit = {
      id: `Discovery ${caseData.discoveryFiles.length + 1}`,
      name: file.name,
      userDescription: "",
      description: `Imported document: ${file.name}`,
      relevance: "Pending AI analysis...",
      pages: []
    };
    caseData.discoveryFiles.push(targetExhibit);
  }
  // Option D: Create a brand new exhibit group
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
