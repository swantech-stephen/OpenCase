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

  // FIX: Explicitly extract ONLY basic case metadata.
  // DO NOT spread `...caseData` as it leaks massive timeline, transcript, and discovery arrays into JSON.stringify()
  const info = caseData.caseInfo || {};
  const lightCaseData = {
    partyRole: caseData.partyRole || "",
    plaintiff: info.plaintiff || "",
    defendant: info.defendant || "",
    exhibits: (caseData.exhibits || []).slice(-15).map(e => ({
      id: String(e.id || "").slice(0, 50),
      description: String(e.description || e.userDescription || "").slice(0, 200)
    }))
  };

  const pages = exhibitObj.pages && exhibitObj.pages.length > 0 
    ? exhibitObj.pages 
    : [{ rawText: exhibitObj.rawText || "", imageBase64: exhibitObj.imageBase64 || null }];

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
          text: `You are an OpenCourt evidence analyzer inspecting ${exhibitObj.id} (Pages ${i + 1} to ${i + pageChunk.length} of ${pages.length}). Analyze all attached text and image evidence for this segment considering the case context above:`
        }
      ];

      pageChunk.forEach((pg, idx) => {
        const pageNum = i + idx + 1;
        const rawPageText = pg.media ? MediaExhibit.contextText(pg) : (pg.rawText || pg.extractedText || "");
        
        // FIX: Clip raw page text per page so OCR text dumps cannot blow up context
        const cleanOCRText = sanitizePromptText(rawPageText).slice(0, 4000);
        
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
        temperature: 0.1,
        response_format: indexerSchema
      }, `Indexing ${exhibitObj.id} (Pages ${i + 1}-${i + pageChunk.length})`);

      if (parsedChunk && parsedChunk.description) {
        chunkedDescriptions.push(`[Pages ${i + 1}-${i + pageChunk.length}]: ${parsedChunk.description}`);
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
};