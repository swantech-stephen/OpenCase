// Function Module: syncCaseFromClerk
/**
 * Reads the clerk documents for the case's court, number, judge, parties, counsel and contact details, compares them
 * with the case details and opens the review. The rules always run; a connected AI model adds the rest.
 * Nothing is changed until the user applies selected changes.
 */
window.syncCaseFromClerk = async function syncCaseFromClerk() {
  const docs = (caseData.clerkDocs || []).filter(doc => doc && doc.pages?.length);
  if (!docs.length) {
    notify("Upload a clerk document first.", "info");
    return;
  }
  if (window.clerkCaseSyncRunning) {
    notify("Already syncing case details. Try again when it finishes.", "info");
    return;
  }

  window.clerkCaseSyncRunning = true;
  try {
    logAI("Case Details", `Reading ${docs.length} clerk document${docs.length === 1 ? "" : "s"}…`);
    const warnings = [];
    const results = [];
    for (const doc of docs) {
      const name = doc.name || doc.id || "Clerk document";
      ClerkDatesAI.docKey(doc);
      const unreadable = await fillMissingDocText(doc, doc.id || name);
      const pages = ClerkDatesAI.docPages(doc);
      if (!pages.some(p => p.text)) {
        warnings.push(`${name}: no readable text. ${unreadable.reason || "The pages have no text layer."}`);
        continue;
      }
      const result = await ClerkCaseDetails.readDocument({
        pages,
        docName: name,
        partyRole: caseData.partyRole,
        ask: aiAvailable ? (messages, responseFormat) => streamFetchJSON({
          model: MODEL_NAME,
          messages,
          temperature: 0.1,
          response_format: responseFormat
        }, `Reading case details in ${name}`) : null
      });
      if (aiAvailable && result.failures.length) {
        warnings.push(`${name}: the AI model couldn't read ${result.usedAI ? "part of" : "all of"} it (${result.failures[0].error.message}).${result.usedAI ? "" : " Only rules were used."}`);
      }
      if (unreadable.pages.length) warnings.push(`${name}: page${unreadable.pages.length === 1 ? "" : "s"} ${unreadable.pages.join(", ")} had no readable text and ${unreadable.pages.length === 1 ? "was" : "were"} skipped.`);
      results.push({ docUid: doc.uid, docName: name, candidates: result.candidates });
    }
    if (!aiAvailable) warnings.unshift("No AI model is connected, so only the court, county, case number, judge and party names found by rules are listed. Connect one in AI settings to also read attorneys, addresses, emails and phones.");

    const changes = ClerkCaseDetails.diff(caseData.caseInfo, results);
    if (!changes.length) {
      logAI("Case Details", "Case details already match the clerk filings.");
      notify(warnings.length ? `No changes found. ${warnings[0]}` : "Case details already match the clerk filings.", warnings.length ? "error" : "info");
      return;
    }

    const applied = await reviewClerkCaseChanges(changes, warnings, docs.length);
    if (applied === null) {
      logAI("Case Details", "Review closed. Nothing was changed.");
      return;
    }
    if (applied) saveCaseState();
    renderAll();
    logAI("Case Details", `Applied ${applied} of ${changes.length} proposed change${changes.length === 1 ? "" : "s"}.`);
    notify(applied ? `Updated ${applied} case detail${applied === 1 ? "" : "s"} from the clerk filings.` : "No changes were applied.", applied ? "success" : "info");
  } catch (err) {
    logAI("Error", `Couldn't sync case details: ${err.message}`);
    notify(`Couldn't sync case details: ${err.message}`, "error");
  } finally {
    window.clerkCaseSyncRunning = false;
  }
}
