// Function Module: readDiscovery
/**
 * Reads served discovery documents (Admissions, RFPs, Interrogatories) and ingests 
 * them directly into the case workspace. `auto` is true when triggered from a batch upload.
 */
window.readDiscovery = async function readDiscovery({ auto = false, discoveryDoc = null } = {}) {
  if (window.discoveryReadRunning) return;

  // Use provided document or fallback to the latest discovery document in caseData
  const doc = discoveryDoc || CaseDocs.discovery(caseData).slice(-1)[0];
  if (!doc?.pages?.length) {
    if (!auto) notify("Upload a discovery document first.", "error");
    return;
  }

  if (!aiAvailable) {
    notify("No AI model is connected. Choose a provider in AI settings first.", "error");
    return;
  }

  window.discoveryReadRunning = true;
  try {
    logAI("Reading Discovery", `${doc.pages.length} page${doc.pages.length === 1 ? "" : "s"}…`);

    // Ensure all pages have text extracted via OCR/text-fill if missing
    if (typeof fillMissingAnswerText === "function") {
      await fillMissingAnswerText(doc);
    }

    // Reassemble clean OCR text across all pages
    const rawText = (doc.pages || [])
      .map(p => p.rawText || p.extractedText || p.text || "")
      .filter(Boolean)
      .join("\n\n");

    if (!rawText.trim()) {
      throw new Error("The discovery document has no readable text.");
    }

    // Call DiscoveryIngest module to process in token-bounded micro-chunks
    const extractedItems = await window.DiscoveryIngest.ingestDiscoveryFile({
      rawText,
      fetchAI: async ({ messages, response_format, temperature }) => {
        return await streamFetchJSON({
          model: MODEL_NAME,
          messages,
          temperature: temperature ?? 0.1,
          response_format
        }, "Reading discovery document");
      },
      onProgress: ({ current, total }) => {
        if (total > 1) logAI("Reading Discovery", `Chunk ${current} of ${total} parsed.`);
      }
    });

    if (!extractedItems || extractedItems.length === 0) {
      doc.readAt = new Date().toISOString();
      renderAll();
      logAI("Reading Discovery", "No interrogatories, RFPs, or admissions were found.");
      notify("No discovery items could be extracted from this document.", "info");
      return;
    }

    // Commit extracted items into case workspace (timeline, interrogatories, documentRequests)
    const servedBy = PartySide ? PartySide.theirSide(caseData.partyRole) : "theirs";
    const newId = () => "disc-" + Math.random().toString(36).substr(2, 9);
    
    const stats = window.DiscoveryIngest.commitToCase(caseData, extractedItems, servedBy, newId);

    doc.readAt = new Date().toISOString();
    renderAll();

    const totalAdded = stats.timeline + stats.interrogatories + stats.documentRequests;
    const filled = stats.updated || 0;
    logAI("Reading Discovery", `Ingested ${totalAdded} item${totalAdded === 1 ? "" : "s"}, filled in ${filled} missing response${filled === 1 ? "" : "s"} (${stats.skipped} skipped as duplicates).`);
    const filledNote = filled ? ` Filled in ${filled} missing ${filled === 1 ? "response" : "responses"} on requests already in the case.` : "";
    notify(
      totalAdded
        ? `Added ${stats.timeline} facts, ${stats.interrogatories} interrogatories, and ${stats.documentRequests} RFPs.${filledNote}`
        : filled ? filledNote.trim() : "All items in this discovery document were already in the case.",
      totalAdded || filled ? "success" : "info"
    );

  } catch (err) {
    logAI("Error", `Couldn't read discovery: ${err.message}`);
    notify(`Couldn't read discovery: ${err.message}`, "error");
  } finally {
    window.discoveryReadRunning = false;
  }
};