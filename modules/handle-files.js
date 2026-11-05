// Function Module: handleFiles
window.handleFiles = async function handleFiles(files, mode = 'exhibits') {
  const clerkDocsBefore = caseData.clerkDocs?.length || 0; // documents after this index were added by this batch
  for (let file of files) {
    const ext = file.name.split('.').pop().toLowerCase();

    // Keep the untouched file on the server before it is converted into page images and text
    const original = await storeOriginal(file);
    if (original) originalRefs.set(file, original);

    // Read metadata for exhibits or discovery docs
    if (mode === 'exhibits' || mode === 'discovery') {
      const metadata = await readFileMetadata(file, original);
      if (metadata) metadataRefs.set(file, metadata);
    }

    if (ext === 'pdf') {
      await processPdfByPage(file, mode);
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      await processImageFile(file, mode);
    } else {
      await processTextOrDocxFile(file, mode);
    }
  }

  // Clear target pointers after processing complete file batch
  targetAppendExhibitIndex = null;


  // Mode-based post-processing & UI renders
  if (mode === 'answer' && typeof window.autoReadAnswer === "function") {
    await window.autoReadAnswer();
  } else if (mode === 'clerk' && typeof window.renderClerkDocs === "function") {
    window.renderClerkDocs();
    if (typeof window.autoFindClerkDates === "function") await window.autoFindClerkDates(clerkDocsBefore);
  } else if (mode === 'discovery' && typeof window.renderDiscoveryDocs === "function") {
    window.renderDiscoveryDocs();
  } else if (mode === 'exhibits' && typeof window.renderExhibits === "function") {
    window.renderExhibits();
  }
};