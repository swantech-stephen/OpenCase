// Function Module: processPdfByPage
window.processPdfByPage = async function processPdfByPage(file, mode) {
  try {
    logAI("PDF Processing", `Loading PDF document: ${file.name}...`);
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    if (mode === 'exhibits' || mode === 'discovery') {
      // A new tagged document (case-documents.js) for this PDF, unless a document's "Page" button was clicked:
      // then the pages join that document instead
      const kind = mode === 'discovery' ? "discovery" : "exhibit";
      const appendIndex = kind === "discovery" ? targetAppendDiscoveryIndex : targetAppendExhibitIndex;
      if (appendIndex === null || !CaseDocs.ofKind(caseData, kind)[appendIndex]) {
        window._currentPdfGroup = CaseDocs.add(caseData, {
          name: file.name,
          userDescription: "",
          description: `PDF Document: ${file.name} (${pdf.numPages} pages)`,
          relevance: "",
          pages: []
        }, kind);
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
      // Line breaks are kept (a deposition transcript's page:line numbers, numbered requests); OCR fills pages with none (#115)
      const pageText = textContent.items.reduce((text, item) => text + item.str + (item.hasEOL ? "\n" : " "), "")
        .split("\n").map(line => line.replace(/\s+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();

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