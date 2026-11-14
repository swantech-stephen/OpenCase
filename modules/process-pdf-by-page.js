// Function Module: processPdfByPage
window.processPdfByPage = async function processPdfByPage(file, mode) {
  try {
    logAI("PDF Processing", `Loading PDF document: ${file.name}...`);
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    if (mode === 'exhibits') {
      if (!caseData.exhibits) caseData.exhibits = [];
      // With an exhibit's "Page" button clicked, the pages join that exhibit instead of starting a new one
      if (targetAppendExhibitIndex === null || !caseData.exhibits[targetAppendExhibitIndex]) {
        window._currentPdfGroup = {
          id: `Exhibit ${caseData.exhibits.length + 1}`,
          name: file.name,
          userDescription: "",
          description: `PDF Document: ${file.name} (${pdf.numPages} pages)`,
          relevance: "Pending AI analysis...",
          pages: []
        };
        caseData.exhibits.push(window._currentPdfGroup);
      }
    } else if (mode === 'discovery') {
      if (!caseData.discoveryFiles) caseData.discoveryFiles = [];
      // With a document's "Page" button clicked, the pages join that document instead of starting a new one
      if (targetAppendDiscoveryIndex === null || !caseData.discoveryFiles[targetAppendDiscoveryIndex]) {
        window._currentPdfGroup = {
          id: `Discovery ${caseData.discoveryFiles.length + 1}`,
          name: file.name,
          userDescription: "",
          description: `PDF Document: ${file.name} (${pdf.numPages} pages)`,
          relevance: "Pending AI analysis...",
          pages: []
        };
        caseData.discoveryFiles.push(window._currentPdfGroup);
      }
    } else if (mode === 'clerk') {
      if (!caseData.clerkDocs) caseData.clerkDocs = [];
      if (targetAppendExhibitIndex === null) {
        window._currentPdfGroup = {
          uid: ClerkDatesAI.newDocKey(),
          id: `Filed Doc ${caseData.clerkDocs.length + 1}`,
          name: file.name,
          dateAdded: new Date().toISOString(),
          userDescription: "",
          description: `Court Filing: ${file.name} (${pdf.numPages} pages)`,
          pages: []
        };
        caseData.clerkDocs.push(window._currentPdfGroup);
      }
    }

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      logAI("Rendering Page", `Extracting ${file.name} (Page ${pageNum}/${pdf.numPages})...`);

      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      canvas.height = viewport.height;
      canvas.width = viewport.width;

      await page.render({ canvasContext: ctx, viewport: viewport }).promise;

      // Extract text content if present
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map(item => item.str).join(' ');

      // Convert page canvas to Base64 image
      const imageBase64 = canvas.toDataURL("image/jpeg", 0.85);

      const groupLabel = window._currentPdfGroup?.id || 'Doc';

      await attachPageToExhibitGroup(file, {
        pageLabel: `${groupLabel}, Pg ${pageNum}`,
        sourceFile: `${file.name} (Pg ${pageNum})`,
        imageBase64: imageBase64,
        rawText: pageText,
        originalPage: pageNum
      }, mode);
    }

    delete window._currentPdfGroup;
  } catch (err) {
    logAI("Error", `PDF processing failed: ${err.message}`);
    delete window._currentPdfGroup;
  }
};