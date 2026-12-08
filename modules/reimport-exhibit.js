// Function Module: reimportExhibit
window.reimportExhibit = async function reimportExhibit(index, question = null, pageNumbers = null) {
  // Resolves true once the exhibit is updated, false when it isn't (the chat agent reports which, issue #80)
  const ex = CaseDocs.exhibits(caseData)[index];
  if (!ex) return false;

  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";

  // Normalize pages array from exhibit
  const allPages = ex.pages && ex.pages.length > 0 
    ? ex.pages 
    : [{ rawText: ex.rawText || "", imageBase64: ex.imageBase64 || null }];

  // 1. Resolve targeted page indices (1-based -> 0-based)
  let targetPagesWithIndices = [];

  if (pageNumbers !== null && pageNumbers !== undefined) {
    const requested = Array.isArray(pageNumbers) ? pageNumbers : [pageNumbers];
    
    // Filter and map valid page numbers
    requested.forEach(pNum => {
      const idx = parseInt(pNum, 10) - 1; // Convert 1-based to 0-based
      if (idx >= 0 && idx < allPages.length) {
        targetPagesWithIndices.push({
          pageNumber: idx + 1,
          pageData: allPages[idx]
        });
      }
    });
  }

  // Fallback to all pages if no specific valid pages were provided
  if (targetPagesWithIndices.length === 0) {
    targetPagesWithIndices = allPages.map((pg, idx) => ({
      pageNumber: idx + 1,
      pageData: pg
    }));
  }

  const targetedPageListStr = targetPagesWithIndices.map(p => `Page ${p.pageNumber}`).join(", ");
  const logMessage = question 
    ? `Re-indexing ${ex.id} (${targetedPageListStr}) with focus question: "${question}"` 
    : `Re-indexing ${ex.id} (${targetedPageListStr}) using active case context...`;

  logAI("Re-analyzing Exhibit", logMessage);

  const indexerSchema = {
    type: "json_schema",
    json_schema: {
      name: "exhibit_analysis",
      strict: true,
      schema: {
        type: "object",
        properties: {
          description: { 
            type: "string", 
            description: "An exact, detailed factual description of the document format, dates, participants, text contents, and visible images across these specific pages." 
          },
          relevance: { 
            type: "string", 
            description: "Direct answer to the targeted focus question and legal relevance to the case strategy." 
          }
        },
        required: ["description"]
      }
    }
  };

  const lightCaseData = {
    partyRole: caseData.partyRole || "PLAINTIFF",
    stage: caseData.stage,
    timeline: caseData.timeline || [],
    counts: countsForAi(),
    exhibits: CaseDocs.exhibits(caseData).map(e => ({
      id: e.id,
      description: e.description
    }))
  };

  const MAX_PAGES_PER_CHUNK = 2; 
  const chunkedDescriptions = [];
  const chunkedRelevances = [];

  try {
    // 2. Process selected pages in chunks of MAX_PAGES_PER_CHUNK
    for (let i = 0; i < targetPagesWithIndices.length; i += MAX_PAGES_PER_CHUNK) {
      const pageChunk = targetPagesWithIndices.slice(i, i + MAX_PAGES_PER_CHUNK);
      const pageRangeLabel = pageChunk.map(p => `Page ${p.pageNumber}`).join(" & ");

      const contentBlocks = [
        {
          type: "text",
          text: `CASE CONTEXT:\n${JSON.stringify(lightCaseData, null, 2)}`
        },
        {
          type: "text",
          text: `You are a Magistrate Court evidence analyzer inspecting ${ex.id} (${pageRangeLabel} of ${allPages.length}). 
CRITICAL REQUIREMENT: In the 'description' field, provide a complete factual summary of what this document segment physically is (dates, sender/receiver, photos, verbatim text, details). DO NOT summarize your task in the description field.`
        }
      ];

      if (ex.userDescription) {
        contentBlocks.push({
          type: "text",
          text: `USER NOTES / DESCRIPTION: '${ex.userDescription}'`
        });
      }

      if (question && String(question).trim().length > 0) {
        contentBlocks.push({
          type: "text",
          text: `TARGETED QUESTION (Answer this ONLY in the 'relevance' field, NOT in description):\n"${question.trim()}"`
        });
      }

      // Attach text and image_url for each selected page in the chunk
      pageChunk.forEach(pItem => {
        const pageNum = pItem.pageNumber;
        const pg = pItem.pageData;
        const cleanOCRText = sanitizePromptText(pg.rawText || pg.extractedText || "");
        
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
      }, `Re-indexing ${ex.id} (${pageRangeLabel})`);

      if (parsedChunk) {
        if (parsedChunk.description) {
          chunkedDescriptions.push(`[${pageRangeLabel}]: ${parsedChunk.description}`);
        }
        if (parsedChunk.relevance) {
          chunkedRelevances.push({ pages: pageChunk.map(p => p.pageNumber), text: parsedChunk.relevance });
        }
      }
    }

    const newDescriptionStr = chunkedDescriptions.join("\n\n").trim();

    // 3. Preserve overall description state if only analyzing a subset of pages
    let finalDescription = ex.description || "";
    if (targetPagesWithIndices.length === allPages.length) {
      finalDescription = newDescriptionStr.length > 30 ? newDescriptionStr : (ex.description || "No description generated.");
    } else if (newDescriptionStr.length > 0) {
      // Replaces an earlier section for the same pages instead of adding another
      finalDescription = ExhibitAnalysisText.mergeTargetedDescription(
        finalDescription, targetPagesWithIndices.map(p => p.pageNumber), newDescriptionStr
      );
    }

    // Newest first; an earlier result for the same pages and question is replaced
    const finalRelevance = ExhibitAnalysisText.mergeRelevance(ex.relevance || "", chunkedRelevances, question);

    // Written onto the exhibit itself, which may have been renumbered while the AI was working
    Object.assign(ex, {
      description: finalDescription,
      relevance: finalRelevance,
      lastAnalyzedQuestion: question || ex.lastAnalyzedQuestion || null,
      lastAnalyzedPages: targetPagesWithIndices.map(p => p.pageNumber),
      isAnalyzing: false
    });

    saveCaseState();
    renderAll();
    logAI("Re-index Complete", `Successfully updated ${ex.id} (${targetedPageListStr}) description and relevance.`);
    return true;

  } catch (err) {
    logAI("Error", `Re-analysis failed for ${ex.id}: ${err.message}`);
    ex.isAnalyzing = false;
    renderAll();
    return false;
  }
}
