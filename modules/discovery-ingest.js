// Dedicated Discovery Ingestion Module (ingest-discovery.js)
//
// Bypasses exhibit indexing to parse served Discovery documents (Admissions, RFPs, Interrogatories, Responses)
// in token-safe chunks, committing them directly into the case workspace arrays.
//
// Dual-format, no DOM code: require()d in tests, imported as a module in browser (sets window.DiscoveryIngest).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DiscoveryIngest = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const side = () => (typeof module === "object" && module.exports ? require("./party-side") : self.PartySide);

  const MAX_INGEST_CHUNK_CHARS = 8000; // Limits prompt chunk to ~2,000 tokens max
  const MAX_TEXT_CHARS = 500;
  const DUPLICATE_SIMILARITY = 0.7;

  const str = (val) => String(val ?? "").trim();

  function clip(text, max) {
    const clean = str(text).replace(/\s+/g, " ");
    return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
  }

  // --- Duplicate Detection Helpers -------------------------------------------------------------

  const STOP_WORDS = new Set(["a", "an", "the", "of", "and", "or", "to", "in", "on", "for", "by", "with", "that", "which", "is", "are", "was", "were", "be", "any", "each", "every", "all", "as", "at", "from", "its", "their", "this", "these", "those", "it"]);

  function words(text) {
    return str(text).toLowerCase().replace(/[‘’]/g, "'").replace(/'s\b/g, "").split(/[^a-z0-9$]+/)
      .filter(w => w && !STOP_WORDS.has(w))
      .map(w => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
  }

  function similarity(a, b) {
    const left = new Set(words(a));
    const right = new Set(words(b));
    if (left.size === 0 || right.size === 0) return 0;
    let shared = 0;
    left.forEach(w => { if (right.has(w)) shared++; });
    return shared / (left.size + right.size - shared);
  }

  function isDuplicate(text, list) {
    return list.some(other => similarity(text, other) >= DUPLICATE_SIMILARITY);
  }

  // --- Token-Safe Document Chunking -----------------------------------------------------------

  /** Splits large document text into strict micro-chunks on item boundary regexes. */
  function chunkRawDocument(rawDocumentText, maxChunkSize = MAX_INGEST_CHUNK_CHARS) {
    const text = str(rawDocumentText);
    if (!text) return [];

    const itemPattern = /(?:\r?\n|^)\s*(?:(?:REQUEST\s+FOR\s+ADMISSION|INTERROGATORY|REQUEST\s+FOR\s+PRODUCTION|REQUEST)\s*(?:NO\.|#)?\s*\d+|\d+\.)\s+/gi;
    const matches = [...text.matchAll(itemPattern)];

    let blocks = [];
    if (matches.length > 0) {
      for (let i = 0; i < matches.length; i++) {
        const start = matches[i].index;
        const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
        const block = text.slice(start, end).trim();
        if (block) blocks.push(block);
      }
    } else {
      blocks = text.split(/\n\s*\n/).filter(b => b.trim().length > 0);
    }

    const safeChunks = [];
    let currentChunk = "";

    for (const block of blocks) {
      if (block.length > maxChunkSize) {
        if (currentChunk) {
          safeChunks.push(currentChunk.trim());
          currentChunk = "";
        }
        for (let i = 0; i < block.length; i += maxChunkSize) {
          safeChunks.push(block.slice(i, i + maxChunkSize).trim());
        }
        continue;
      }

      if ((currentChunk.length + block.length) > maxChunkSize) {
        safeChunks.push(currentChunk.trim());
        currentChunk = block;
      } else {
        currentChunk += (currentChunk ? "\n\n" : "") + block;
      }
    }

    if (currentChunk.trim()) {
      safeChunks.push(currentChunk.trim());
    }

    return safeChunks;
  }

  function buildIngestSchema() {
    return {
      type: "json_schema",
      json_schema: {
        name: "discovery_ingestion_extraction",
        strict: true,
        schema: {
          type: "object",
          properties: {
            extractedItems: {
              type: "array",
              description: "Discovery requests, admissions, RFPs, or responses extracted from snippet.",
              items: {
                type: "object",
                properties: {
                  kind: { 
                    type: "string", 
                    enum: ["admission", "interrogatory", "rfp"],
                    description: "Category of discovery item."
                  },
                  promptText: { type: "string", description: "The statement to admit, question asked, or document requested." },
                  responseText: { type: "string", description: "The party's answer, response, or objection text (or empty if unanswered)." },
                  admissionStatus: { 
                    type: "string", 
                    enum: ["Admitted", "Denied", "Objected", "Pending"],
                    description: "Status for requests for admission."
                  }
                },
                required: ["kind", "promptText", "responseText", "admissionStatus"],
                additionalProperties: false
              }
            }
          },
          required: ["extractedItems"],
          additionalProperties: false
        }
      }
    };
  }

  // --- Main Ingestion Execution Engine --------------------------------------------------------

  /**
   * Processes a raw discovery file string in token-safe micro-chunks.
   * Does NOT pass full case context to prevent context window overflow.
   */
  async function ingestDiscoveryFile({ rawText, fetchAI, onProgress }) {
    const chunks = chunkRawDocument(rawText, MAX_INGEST_CHUNK_CHARS);
    const extractedResults = [];
    const schema = buildIngestSchema();
    const total = chunks.length;

    for (let index = 0; index < total; index++) {
      if (typeof onProgress === "function") {
        onProgress({ current: index + 1, total });
      }

      const messages = [
        {
          role: "system",
          content: "You parse served legal discovery documents into structured JSON. Extract requests for admission, interrogatories, requests for production (RFPs), and any associated answers, responses, or objections cleanly without altering their essential meaning."
        },
        {
          role: "user",
          content: `Extract discovery items from this document text:\n\n${chunks[index]}`
        }
      ];

      try {
        const response = await fetchAI({
          messages,
          response_format: schema,
          temperature: 0.1
        });
        
        if (response && Array.isArray(response.extractedItems)) {
          extractedResults.push(...response.extractedItems);
        }
      } catch (err) {
        console.error(`Error parsing chunk ${index + 1}/${total}:`, err);
      }
    }

    return extractedResults;
  }

  /**
   * Directly writes ingested items into caseData arrays (timeline, interrogatories, documentRequests).
   */
  function commitToCase(caseData, extractedItems, servedBy, newId) {
    const summary = { timeline: 0, interrogatories: 0, documentRequests: 0, skipped: 0 };
    const partyRole = caseData.partyRole || "PLAINTIFF";
    const sideResolver = side();
    const sideTag = servedBy || (sideResolver ? sideResolver.theirSide(partyRole) : "theirs");

    if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
    if (!Array.isArray(caseData.interrogatories)) caseData.interrogatories = [];
    if (!Array.isArray(caseData.documentRequests)) caseData.documentRequests = [];

    extractedItems.forEach(item => {
      const promptText = str(item.promptText);
      if (!promptText) return;

      if (item.kind === "admission") {
        const existingTexts = caseData.timeline.map(t => typeof t === "object" ? t.event || t.description : t);
        if (isDuplicate(promptText, existingTexts)) { summary.skipped++; return; }

        caseData.timeline.push({
          id: newId(),
          event: clip(promptText, MAX_TEXT_CHARS),
          status: str(item.admissionStatus) || "Pending",
          response: clip(item.responseText, MAX_TEXT_CHARS),
          date: "",
          servedBy: sideTag
        });
        summary.timeline++;

      } else if (item.kind === "interrogatory") {
        const existingTexts = caseData.interrogatories.map(i => i.text);
        if (isDuplicate(promptText, existingTexts)) { summary.skipped++; return; }

        caseData.interrogatories.push({
          id: newId(),
          text: clip(promptText, MAX_TEXT_CHARS),
          response: clip(item.responseText, MAX_TEXT_CHARS),
          servedBy: sideTag,
          status: item.responseText ? "Answered" : "Pending"
        });
        summary.interrogatories++;

      } else if (item.kind === "rfp") {
        const existingTexts = caseData.documentRequests.map(r => r.text);
        if (isDuplicate(promptText, existingTexts)) { summary.skipped++; return; }

        caseData.documentRequests.push({
          id: newId(),
          text: clip(promptText, MAX_TEXT_CHARS),
          response: clip(item.responseText, MAX_TEXT_CHARS),
          servedBy: sideTag,
          status: item.responseText ? "Responded" : "Pending"
        });
        summary.documentRequests++;
      }
    });

    return summary;
  }

  return {
    chunkRawDocument,
    buildIngestSchema,
    ingestDiscoveryFile,
    commitToCase
  };
});

/**
 * Automatically parses newly uploaded discovery documents without running exhibit LLM analysis.
 */
window.autoReadDiscovery = async function autoReadDiscovery(startIndex = 0) {
  const docsToProcess = (caseData.discoveryDocs || []).slice(startIndex);
  if (docsToProcess.length === 0) return;

  for (const doc of docsToProcess) {
    // Reassemble raw extracted text across all pages in the document
    const rawText = (doc.pages || [])
      .map(pg => pg.rawText || pg.extractedText || "")
      .join("\n\n");

    if (!rawText.trim()) continue;

    notify(`Parsing discovery items from ${doc.id || "document"}...`, "info");

    try {
      // 1. Ingest document via discrete micro-chunks
      const extractedItems = await window.DiscoveryIngest.ingestDiscoveryFile({
        rawText,
        fetchAI: async ({ messages, response_format, temperature }) => {
          return await streamFetchJSON({
            model: MODEL_NAME,
            messages,
            temperature,
            response_format
          }, `Parsing ${doc.id || "Discovery Document"}`);
        }
      });

      // 2. Commit admissions, RFPs, and interrogatories directly into workspace
      const stats = window.DiscoveryIngest.commitToCase(
        caseData,
        extractedItems,
        "theirs", // default side served by opposing party
        () => "id-" + Math.random().toString(36).substr(2, 9)
      );

      notify(`Added ${stats.timeline} facts, ${stats.interrogatories} interrogatories, and ${stats.documentRequests} RFPs to workspace.`, "success");
    } catch (err) {
      console.error(`Discovery ingestion failed for ${doc.id}:`, err);
      notify(`Failed to parse discovery document ${doc.id}`, "error");
    }
  }

  // Re-render UI workspace with new items
  if (typeof renderAll === "function") renderAll();
};