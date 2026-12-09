// Function Module: handleFiles
window.handleFiles = async function handleFiles(files, mode = 'exhibits') {
  const clerkDocsBefore = caseData.clerkDocs?.length || 0; // documents after this index were added by this batch
  const discoveryBefore = CaseDocs.discovery(caseData).length;
  for (let file of files) {
    const ext = file.name.split('.').pop().toLowerCase();
    const mediaKind = MediaExhibit.kindOf(file.name, file.type);

    // Recordings are evidence, not filings: they can't be part of the answer or a clerk document
    if (mediaKind && (mode === 'answer' || mode === 'clerk')) {
      notify(`${file.name} is a recording. Add audio and video files as exhibits instead.`, "error");
      continue;
    }

    // The same file again (same SHA-256): ask before adding a second copy (issue #124). Pages added to an exhibit
    // or a discovery document, and the answer's pages, are not asked about.
    if ((mode === "exhibits" || mode === "discovery") && targetAppendExhibitIndex == null && targetAppendDiscoveryIndex == null && !(await checkDuplicateUpload(file))) continue;

    // Keep the untouched file on the server before it is converted into page images and text
    const original = await storeOriginal(file);
    if (original) originalRefs.set(file, original);

    // Read metadata for exhibits or discovery docs
    if (mode === 'exhibits') {
      const metadata = await readFileMetadata(file, original);
      if (metadata) metadataRefs.set(file, metadata);
    }

    if (mediaKind) {
      await processMediaFile(file, mode);
    } else if (ext === 'pdf') {
      await processPdfByPage(file, mode);
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      await processImageFile(file, mode);
    } else {
      await processTextOrDocxFile(file, mode);
    }
  }

  // Clear target pointers after processing complete file batch
  targetAppendExhibitIndex = null;
  targetAppendDiscoveryIndex = null;

  // Scanned pages get their text from OCR, in this browser, before anything reads them (issue #115)
  if (ocrAutoEnabled() && OcrPages.pending(caseData).length) await ocrScannedPages({ quiet: true });

  // Mode-based post-processing & UI renders
  // The AI reads new uploads only when "Run AI on new uploads" is on in AI settings (issue #105)
  const auto = shouldAutoRunAi();
  const manualHint = (button) => {
    if (aiAvailable) notify(`Added. Choose ${button} when you want the AI to read it.`, "info");
  };
  if (mode === 'answer') {
    if (auto && typeof window.autoReadAnswer === "function") await window.autoReadAnswer();
    else manualHint("Read the answer");
  } else if (mode === 'clerk' && typeof window.renderClerkDocs === "function") {
    window.renderClerkDocs();
    if (auto && typeof window.autoFindClerkDates === "function") await window.autoFindClerkDates(clerkDocsBefore);
    else manualHint("Find dates on the document");
  } else if (mode === 'discovery') {
    if (typeof window.renderDiscoveryDocs === "function") window.renderDiscoveryDocs();
    // Each new document goes through Ingest, with its review, like pressing the button on it
    if (auto) {
      for (let i = discoveryBefore; i < CaseDocs.discovery(caseData).length; i++) await ingestDiscoveryDoc(i);
    }
    else manualHint("Ingest on the document");
  } else if (mode === 'exhibits' && typeof window.renderExhibits === "function") {
    window.renderExhibits();
    if (!auto) manualHint("Analyze on the exhibit");
  }
};