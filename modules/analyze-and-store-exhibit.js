// Function Module: analyzeAndStoreExhibit
window.analyzeAndStoreExhibit = async function analyzeAndStoreExhibit(exhibitObj) {
  const indexerSchema = {
    type: "json_schema",
    json_schema: {
      name: "exhibit_analysis",
      strict: true,
      schema: {
        type: "object",
        properties: {
          description: { type: "string", description: "Detailed description of images/text across all pages of this exhibit" }
        },
        required: ["description"]
      }
    }
  };

  // Strip heavy base64 image data from caseData to avoid context overflow
  const lightCaseData = {
    ...caseData,
    exhibits: (caseData.exhibits || []).map(e => ({
      id: e.id,
      description: e.description
    }))
  };

  const pages = exhibitObj.pages && exhibitObj.pages.length > 0 
    ? exhibitObj.pages 
    : [{ rawText: exhibitObj.rawText || "", imageBase64: exhibitObj.imageBase64 || null }];

  // Reduced from 4 to 2 pages per call to prevent LM Studio OOM errors
  const MAX_PAGES_PER_CHUNK = 2; 
  const chunkedDescriptions = [];

  try {
    for (let i = 0; i < pages.length; i += MAX_PAGES_PER_CHUNK) {
      const pageChunk = pages.slice(i, i + MAX_PAGES_PER_CHUNK);
      
      const contentBlocks = [
        {
          type: "text",
          text: `CASE CONTEXT:\n${JSON.stringify(lightCaseData, null, 2)}`
        },
        {
          type: "text",
          text: `You are a OpenCourt evidence analyzer inspecting ${exhibitObj.id} (Pages ${i + 1} to ${i + pageChunk.length} of ${pages.length}). Analyze all attached text and image evidence for this segment considering the case context above:`
        }
      ];

      pageChunk.forEach((pg, idx) => {
        const pageNum = i + idx + 1;
        // A recording page carries its length and file details, then whatever transcript the user typed
        const cleanOCRText = sanitizePromptText(pg.media ? MediaExhibit.contextText(pg) : (pg.rawText || pg.extractedText || ""));
        
        contentBlocks.push({
          type: "text",
          text: `\n--- PAGE ${pageNum} ---\nText: ${cleanOCRText || "[No extracted text]"}`
        });

        if (pg.imageBase64) {
          contentBlocks.push({
            type: "image_url",
            image_url: { url: pg.imageBase64 }
          });
        }
      });

      const parsedChunk = await streamFetchJSON({
        model: MODEL_NAME,
        messages: [{ role: "user", content: contentBlocks }],
        temperature: 0.1, // Reduced temperature for stable JSON output
        response_format: indexerSchema
      }, `Indexing ${exhibitObj.id} (Pages ${i + 1}-${i + pageChunk.length})`);

      if (parsedChunk) {
        if (parsedChunk.description) chunkedDescriptions.push(`[Pages ${i + 1}-${i + pageChunk.length}]: ${parsedChunk.description}`);
      }
    }

    const finalExhibit = {
      ...exhibitObj,
      userDescription: exhibitObj.userDescription || "",
      description: chunkedDescriptions.join("\n\n") || "No description generated.",
      isAnalyzing: false
    };

    const existingIdx = caseData.exhibits.findIndex(e => e.id === exhibitObj.id);
    if (existingIdx !== -1) {
      caseData.exhibits[existingIdx] = finalExhibit;
    } else {
      caseData.exhibits.push(finalExhibit);
    }

     
    renderAll();

  } catch (err) {
    logAI("Error", `Analysis failed for ${exhibitObj.id}: ${err.message}`);
    exhibitObj.isAnalyzing = false;
    renderAll();
  }
}
