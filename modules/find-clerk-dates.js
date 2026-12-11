// Function Module: findClerkDates
/**
 * Reads a clerk document for hearing, filing and deadline dates and opens the review. The date rules always
 * run; a connected AI model refines them. `auto` is true when it starts from an upload, where finding nothing
 * is not an error.
 */
window.findClerkDates = async function findClerkDates(index, { auto = false } = {}) {
  const doc = caseData.clerkDocs?.[index];
  if (!doc) return;
  const name = doc.name || doc.id || "this document";
  if (clerkDatesRunning) {
    if (!auto) notify("Already looking for dates in a document. Try again when it finishes.", "info");
    return;
  }
  if (!doc.pages?.length) {
    if (!auto) notify(`${name} has no pages to read.`, "error");
    return;
  }

  window.clerkDatesRunning = true;
  try {
    ClerkDatesAI.docKey(doc);
    logAI("Finding Dates", `${name}: reading ${doc.pages.length} page${doc.pages.length === 1 ? "" : "s"}…`);
    const unreadable = await fillMissingDocText(doc, doc.id || name);
    const pages = ClerkDatesAI.docPages(doc);
    if (!pages.some(p => p.text)) {
      const reason = unreadable.reason || "The pages have no text layer.";
      logAI("Finding Dates", `${name}: no readable text. ${reason}`);
      notify(`Couldn't read any text in ${name}. ${reason} You can add its dates to the calendar by hand.`, "error");
      return;
    }

    const result = await ClerkDatesAI.readDates({
      pages,
      docName: name,
      ask: aiAvailable ? (messages, responseFormat) => streamFetchJSON({
        model: MODEL_NAME,
        messages,
        temperature: 0.1,
        response_format: responseFormat
      }, `Finding dates in ${name}`) : null,
      onProgress: (done, total) => {
        if (total > 1) logAI("Finding Dates", `Part ${done} of ${total} done.`);
      }
    });

    if (result.docType) doc.docType = result.docType;
    doc.datesFoundAt = new Date().toISOString();

    const warnings = [];
    if (!aiAvailable) warnings.push("No AI model is connected, so these come from date and deadline rules only. Connect one in AI settings to have it check them.");
    else if (result.failures.length) {
      warnings.push(result.usedAI
        ? `The AI model couldn't read ${result.failures.length} part${result.failures.length === 1 ? "" : "s"} of the document (${result.failures[0].error.message}). Dates from those parts come from the rules only.`
        : `The AI model couldn't be used (${result.failures[0].error.message}). These come from date and deadline rules only.`);
    }
    if (unreadable.pages.length) {
      warnings.push(`${unreadable.pages.length === 1 ? "Page" : "Pages"} ${unreadable.pages.join(", ")} ${unreadable.pages.length === 1 ? "has" : "have"} no readable text, so ${unreadable.pages.length === 1 ? "it was" : "they were"} skipped.${unreadable.reason ? ` ${unreadable.reason}.` : ""}`);
    }
    result.unresolved.forEach(item => {
      warnings.push(`Page ${item.page}: “${item.phrase}” has no date to count from in this document, so no deadline was added. Add it by hand once you know the date.`);
    });

    const proposals = ClerkDatesAI.toProposals(result.events, caseData.clerkCalendarEvents || []);
    if (proposals.length === 0) {
      renderAll();
      logAI("Finding Dates", `${name}: no dates found.`);
      notify(warnings.length && !auto ? `No dates found in ${name}. ${warnings[0]}` : `No dates found in ${name}. You can add them to the calendar by hand.`, auto ? "info" : (warnings.length ? "error" : "info"));
      return;
    }

    logAI("Finding Dates", `${name}: ${proposals.length} date${proposals.length === 1 ? "" : "s"} to review${result.usedAI ? "" : " (rules only)"}.`);
    renderAll();
    const accepted = await reviewClerkDates(proposals, { doc, docType: doc.docType, warnings });
    if (accepted === null) {
      logAI("Finding Dates", "Review closed. Nothing was added to the calendar.");
      return;
    }
    const added = ClerkDatesAI.applyEvents(caseData, accepted, doc);
    window.clerkCalendarShift = 0;   // the calendar goes back to the month of the earliest event
    renderAll();
    logAI("Finding Dates", `Added or updated ${added} of ${proposals.length} proposed event${proposals.length === 1 ? "" : "s"} on the calendar.`);
    notify(added ? `Added or updated ${added} ${added === 1 ? "event" : "events"} on the calendar.` : "No events were added.", added ? "success" : "info");
  } catch (err) {
    logAI("Error", `Couldn't find dates in ${name}: ${err.message}`);
    notify(`Couldn't find dates in ${name}: ${err.message}`, "error");
  } finally {
    window.clerkDatesRunning = false;
  }
}

/** Runs findClerkDates for each document added by an upload, one review at a time. */
window.autoFindClerkDates = async function autoFindClerkDates(fromIndex) {
  const total = caseData.clerkDocs?.length || 0;
  for (let i = fromIndex; i < total; i++) await findClerkDates(i, { auto: true });
}
