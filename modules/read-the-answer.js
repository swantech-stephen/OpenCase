// Function Module: readTheAnswer
/**
 * Reads the answer and opens the review. `auto` is true when it starts from an upload, where a case with
 * nothing to match the answer against is skipped without an error.
 */
window.readTheAnswer = async function readTheAnswer({ auto = false } = {}) {
  if (answerReadRunning) return;
  const answer = CaseDocs.answer(caseData);
  if (!answer?.pages?.length) {
    notify("Upload the answer first.", "error");
    return;
  }
  if (!aiAvailable) {
    notify("No AI model is connected. Choose a provider in AI settings first.", "error");
    return;
  }

  const isDefense = caseData.partyRole === "DEFENDANT";
  // The answer responds to what our side asserted, never to the other side's own events or counts
  const ours = (item) => PartySide.isOurs(item, caseData.partyRole);
  const tRefs = AnswerIngest.timelineRefs(caseData.timeline, ours);
  const cRefs = isDefense ? [] : AnswerIngest.countRefs(caseData.counts, ours);
  if (tRefs.length === 0 && cRefs.length === 0) {
    if (!auto) notify("Add timeline events or counts first, so there is something to match the answer to.", "error");
    return;
  }

  window.answerReadRunning = true;
  holdCaseHistory("reading the answer"); // everything it changes is one step in History
  try {
    logAI("Reading the Answer", `${answer.pages.length} page${answer.pages.length === 1 ? "" : "s"}…`);
    const unreadable = await fillMissingAnswerText(answer);
    const pages = AnswerIngest.answerPages(answer);
    if (!pages.some(p => p.text)) {
      throw new Error(unreadable.reason
        ? `The answer has no readable text. ${unreadable.reason}`
        : "The answer has no readable text.");
    }

    // "Defendant denies Paragraph 54" is matched through the complaint: facts carry their paragraph once the
    // complaint is ingested, and the rest are matched to a paragraph by their wording
    const complaintDoc = CaseDocs.complaint(caseData);
    const complaintParas = complaintDoc ? ComplaintIngest.paragraphs(ComplaintIngest.docPages(complaintDoc)) : [];

    const result = await AnswerIngest.readAnswer({
      paragraphOf: item => ComplaintIngest.paragraphFor(item, complaintParas),
      jurisdiction: caseData.caseInfo && caseData.caseInfo.jurisdiction,
      pages,
      timeline: caseData.timeline,
      counts: caseData.counts,
      includeCounts: !isDefense,
      include: ours,
      ask: (messages, responseFormat) => streamFetchJSON({
        model: MODEL_NAME,
        messages,
        temperature: 0.1,
        response_format: responseFormat
      }, "Reading the answer"),
      onProgress: (done, total) => {
        if (total > 1) logAI("Reading the Answer", `Part ${done} of ${total} done.`);
      }
    });

    if (result.chunks.length > 0 && result.failures.length === result.chunks.length) {
      throw result.failures[0].error;
    }

    const changes = AnswerIngest.proposeChanges(caseData, result.merged, { tRefs: result.tRefs, cRefs: result.cRefs, includeCounts: !isDefense });
    // With the complaint in the case, only its factual paragraphs are worth a warning (not parties, counts, relief)
    if (complaintDoc && result.paragraphs) {
      const facts = new Set(ComplaintIngest.read(complaintParas).facts.map(f => f.paragraph));
      result.paragraphs.unmatched = result.paragraphs.unmatched.filter(n => facts.has(n));
    }
    const warnings = answerReadWarnings(result, unreadable, isDefense, Boolean(complaintDoc));

    if (changes.length === 0) {
      answer.readAt = new Date().toISOString();
      renderAll();
      logAI("Reading the Answer", "Nothing in the timeline or counts needs to change.");
      notify(warnings.length
        ? `Nothing to update from the answer. ${warnings[0]}`
        : "The answer doesn't change anything in the timeline or counts.", warnings.length ? "error" : "info");
      return;
    }

    logAI("Reading the Answer", `${changes.length} change${changes.length === 1 ? "" : "s"} to review.`);
    const applied = await reviewAnswerChanges(changes, warnings, pages.length);
    if (applied === null) {
      logAI("Reading the Answer", "Review closed. Nothing was changed.");
      return;
    }
    answer.readAt = new Date().toISOString();
    renderAll();
    logAI("Reading the Answer", `Applied ${applied} of ${changes.length} proposed change${changes.length === 1 ? "" : "s"}.`);
    notify(applied ? `Updated ${applied} ${applied === 1 ? "item" : "items"} from the answer.` : "No changes were applied.", applied ? "success" : "info");
  } catch (err) {
    logAI("Error", `Couldn't read the answer: ${err.message}`);
    notify(`Couldn't read the answer: ${err.message}`, "error");
  } finally {
    window.answerReadRunning = false;
    releaseCaseHistory();
  }
}
