// Function Module: readDocument (with readTheAnswer defaulting to docType: "answer")
/**
 * Reads an opposing party's filing (an Answer by default, or Discovery Requests when `docType: "discovery"`)
 * and opens the review modal.
 *
 * Options:
 * - `docType`: "answer" (default) | "discovery"
 * - `doc`: optional document object with `.pages` (defaults to `CaseDocs.answer(caseData)` for answers, or the latest discovery upload)
 * - `setName`: label for discovery sets (e.g., "Defendant's 1st Discovery"), defaults to `doc.title` or "Set 1"
 * - `auto`: true when triggered automatically on upload
 */
window.readDocument = async function readDocument({
  docType = "answer",
  doc = null,
  setName = "",
  auto = false
} = {}) {
  const isDiscovery = String(docType || "").toLowerCase() === "discovery";
  const ingest = window.DocIngest || window.AnswerIngest;

  if (window.answerReadRunning || window.docReadRunning) return;

  // Resolve which document object to read
  const targetDoc = doc || (isDiscovery ? caseData.discoveryDoc : CaseDocs.answer(caseData));
  const docLabel = isDiscovery ? "discovery requests" : "answer";
  const logTitle = isDiscovery ? "Reading Discovery" : "Reading the Answer";

  if (!targetDoc?.pages?.length) {
    notify(`Upload the ${docLabel} first.`, "error");
    return;
  }
  if (!aiAvailable) {
    notify("No AI model is connected. Choose a provider in AI settings first.", "error");
    return;
  }

  const isDefense = caseData.partyRole === "DEFENDANT";
  // For an Answer, we only match against our own timeline/counts.
  // For Discovery, any timeline item or count in the case can be cross-referenced.
  const ours = (item) => PartySide.isOurs(item, caseData.partyRole);
  const tRefs = ingest.timelineRefs(caseData.timeline, isDiscovery ? null : ours);
  const cRefs = (!isDiscovery && isDefense)
    ? []
    : ingest.countRefs(caseData.counts, isDiscovery ? null : ours);

  // Answers require existing items to match against; Discovery extracts new requests even on an empty case
  if (!isDiscovery && tRefs.length === 0 && cRefs.length === 0) {
    if (!auto) notify("Add timeline events or counts first, so there is something to match the answer to.", "error");
    return;
  }

  window.answerReadRunning = true;
  window.docReadRunning = true;

  try {
    logAI(logTitle, `${targetDoc.pages.length} page${targetDoc.pages.length === 1 ? "" : "s"}…`);

    // Reuse existing OCR / missing-text extractor on whichever document was passed
    const unreadable = await fillMissingAnswerText(targetDoc);
    const pages = (ingest.docPages || ingest.answerPages)(targetDoc);

    if (!pages.some(p => p.text)) {
      throw new Error(unreadable.reason
        ? `The ${docLabel} has no readable text. ${unreadable.reason}`
        : `The ${docLabel} has no readable text.`);
    }

    const readerFn = ingest.readDocument || ingest.readAnswer;
    const result = await readerFn({
      jurisdiction: caseData.caseInfo && caseData.caseInfo.jurisdiction,
      docType: isDiscovery ? "discovery" : "answer",
      pages,
      timeline: caseData.timeline,
      counts: caseData.counts,
      includeCounts: isDiscovery ? true : !isDefense,
      include: isDiscovery ? null : ours,
      ask: (messages, responseFormat) => streamFetchJSON({
        model: MODEL_NAME,
        messages,
        temperature: 0.1,
        response_format: responseFormat
      }, `Reading the ${docLabel}`),
      onProgress: (done, total) => {
        if (total > 1) logAI(logTitle, `Part ${done} of ${total} done.`);
      }
    });

    if (result.chunks.length > 0 && result.failures.length === result.chunks.length) {
      throw result.failures[0].error;
    }

    const resolvedSetName = setName || targetDoc.title || targetDoc.name || "Set 1";
    const changes = ingest.proposeChanges(caseData, result.merged, {
      docType: isDiscovery ? "discovery" : "answer",
      setName: resolvedSetName,
      tRefs: result.tRefs,
      cRefs: result.cRefs,
      includeCounts: isDiscovery ? true : !isDefense
    });

    const warnings = typeof answerReadWarnings === "function"
      ? answerReadWarnings(result, unreadable, isDefense)
      : [];

    if (changes.length === 0) {
      targetDoc.readAt = new Date().toISOString();
      renderAll();
      const emptyMsg = isDiscovery
        ? "No new discovery requests were found in this document."
        : "Nothing in the timeline or counts needs to change.";
      logAI(logTitle, emptyMsg);
      notify(
        warnings.length ? `Nothing to update from the ${docLabel}. ${warnings[0]}` : emptyMsg,
        warnings.length ? "error" : "info"
      );
      return;
    }

    const itemNoun = isDiscovery ? "request" : "change";
    logAI(logTitle, `${changes.length} ${itemNoun}${changes.length === 1 ? "" : "s"} to review.`);

    const applied = await reviewAnswerChanges(changes, warnings, pages.length, {
      docType: isDiscovery ? "discovery" : "answer",
      setName: resolvedSetName
    });

    if (applied === null) {
      logAI(logTitle, "Review closed. Nothing was changed.");
      return;
    }

    targetDoc.readAt = new Date().toISOString();
    renderAll();

    logAI(logTitle, `Applied ${applied} of ${changes.length} proposed ${itemNoun}${changes.length === 1 ? "" : "s"}.`);
    notify(
      applied
        ? (isDiscovery
            ? `Imported ${applied} discovery ${applied === 1 ? "request" : "requests"}.`
            : `Updated ${applied} ${applied === 1 ? "item" : "items"} from the answer.`)
        : "No changes were applied.",
      applied ? "success" : "info"
    );
  } catch (err) {
    logAI("Error", `Couldn't read the ${docLabel}: ${err.message}`);
    notify(`Couldn't read the ${docLabel}: ${err.message}`, "error");
  } finally {
    window.answerReadRunning = false;
    window.docReadRunning = false;
  }
};

// Backward-compatible wrapper: defaults to reading the Answer
window.readTheAnswer = function readTheAnswer(opts = {}) {
  return window.readDocument({ ...opts, docType: opts.docType || "answer" });
};