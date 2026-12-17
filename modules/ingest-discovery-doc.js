// Function Module: ingestDiscoveryDoc
/**
 * The "Ingest" button on a discovery document (issue #62). Reads the document for its interrogatories,
 * requests for production and requests for admission, opens the review, and adds the ones the user keeps to
 * the case. The numbering rules always run; a connected AI model adds what they missed.
 */
window.ingestDiscoveryDoc = async function ingestDiscoveryDoc(index) {
  const doc = CaseDocs.discovery(caseData)?.[index];
  if (!doc) return { error: "No such discovery document." };
  const name = doc.id || doc.name || "this document";
  if (discoveryIngestRunning) {
    notify("Already reading a discovery document. Try again when it finishes.", "info");
    return { error: "Already reading a discovery document." };
  }
  if (!doc.pages?.length) {
    notify(`${name} has no pages to read.`, "error");
    return { error: `${name} has no pages to read.` };
  }

  window.discoveryIngestRunning = true;
  holdCaseHistory("ingesting discovery"); // everything it changes is one step in History
  try {
    logAI("Ingesting Discovery", `${name}: reading ${doc.pages.length} page${doc.pages.length === 1 ? "" : "s"}…`);
    const unreadable = await fillMissingDocText(doc, name);
    const pages = DiscoveryIngest.docPages(doc);
    if (!pages.some(p => p.text)) {
      const reason = unreadable.reason || "The pages have no text layer.";
      logAI("Ingesting Discovery", `${name}: no readable text. ${reason}`);
      notify(`Couldn't read any text in ${name}. ${reason} You can add its requests by hand.`, "error");
      return { error: `No readable text. ${reason}` };
    }

    const result = await DiscoveryIngest.readDocument({
      pages,
      docName: doc.name || name,
      ask: aiAvailable ? (messages, responseFormat) => streamFetchJSON({
        model: MODEL_NAME,
        messages,
        temperature: 0.1,
        response_format: responseFormat
      }, `Reading ${name}`, { job: "ingest" }) : null,
      onProgress: (done, total) => {
        if (total > 1) logAI("Ingesting Discovery", `Part ${done} of ${total} done.`);
      }
    });

    // A second reading (#453, AI settings → Second reading): the checking model reads the document again, and each
    // request says whether the two readings agree. Requests the numbering found alone are certain and not checked.
    const check = SecondCheck.settings(aiSettings);
    if (check.on && aiAvailable && result.usedAI) {
      const model = check.model || (typeof activeAiModel === "function" ? activeAiModel() : MODEL_NAME);
      logAI("Ingesting Discovery", `${name}: a second model (${model}) is reading it again to check.`);
      try {
        const second = await DiscoveryIngest.readDocument({ pages, docName: doc.name || name,
          ask: (messages, responseFormat) => streamFetchJSON({ model, messages, temperature: 0, response_format: responseFormat }, `Second reading of ${name} (${model})`, { model: check.model }) });
        if (!second.usedAI) throw (second.failures[0] && second.failures[0].error) || new Error("no reply");
        SecondCheck.checkItems(result.items.filter(it => it.source !== "rules"), second.items, { model });
      } catch (err) {
        const failed = { failed: true, why: `The second reading failed: ${err && err.message ? err.message : "AI error"}`, model };
        result.items.filter(it => it.source !== "rules").forEach(it => { it.check = failed; });
      }
    }

    const warnings = [];
    if (!aiAvailable) warnings.push("No AI model is connected, so these were found by their numbering alone. Connect one in AI settings to have it look for requests the numbering missed.");
    else if (result.failures.length) {
      warnings.push(result.usedAI
        ? `The AI model couldn't read ${result.failures.length} part${result.failures.length === 1 ? "" : "s"} of the document (${result.failures[0].error.message}). Requests from those parts were found by their numbering alone.`
        : `The AI model couldn't be used (${result.failures[0].error.message}). These were found by their numbering alone.`);
    }
    if (unreadable.pages.length) {
      const one = unreadable.pages.length === 1;
      warnings.push(`${one ? "Page" : "Pages"} ${unreadable.pages.join(", ")} ${one ? "has" : "have"} no readable text, so ${one ? "it was" : "they were"} skipped.${unreadable.reason ? ` ${unreadable.reason}.` : ""}`);
    }
    if (result.unsupported) {
      warnings.push(`The AI model listed ${result.unsupported} ${result.unsupported === 1 ? "request" : "requests"} that the document's text doesn't contain. ${result.unsupported === 1 ? "It was" : "They were"} left out.`);
    }

    const proposals = DiscoveryIngest.toProposals(result.items, caseData, result.servedBy);
    if (proposals.length === 0) {
      logAI("Ingesting Discovery", `${name}: no numbered requests found.`);
      notify(`No numbered requests found in ${name}.${warnings.length ? ` ${warnings[0]}` : ""} You can add them by hand.`, warnings.length ? "error" : "info");
      return { added: 0, updated: 0, skipped: 0, error: "No numbered requests found." };
    }

    logAI("Ingesting Discovery", `${name}: ${DiscoveryIngest.summary(proposals)} to review${result.usedAI ? "" : " (numbering only)"}.`);
    const kept = await reviewIngestedDiscovery(proposals, { doc, docIdx: index, result, warnings });
    if (kept === null) {
      logAI("Ingesting Discovery", "Review closed. Nothing was added.");
      return { closed: true, added: 0, updated: 0, skipped: 0 };
    }

    const outcome = DiscoveryIngest.applyItems(caseData, kept.items, {
      servedBy: kept.servedBy,
      servedOn: DiscoveryResponse.parseDate(kept.servedOn),
      newId: newDiscoveryId,
      docLabel: doc.id || "",
      respondedOn: result.isResponse ? DiscoveryIngest.servedDate(pages) : ""
    });
    if (outcome.added || outcome.updated) {
      doc.ingestedAt = new Date().toISOString();
      doc.ingestedItems = (Number(doc.ingestedItems) || 0) + outcome.added + outcome.updated;
    }
    renderAll();

    const parts = [];
    if (outcome.added) parts.push(`added ${outcome.added} ${outcome.added === 1 ? "request" : "requests"}`);
    if (outcome.updated) parts.push(`updated ${outcome.updated} already in the case`);
    if (outcome.skipped) parts.push(`skipped ${outcome.skipped} already in the case`);
    const text = parts.length ? `${name}: ${parts.join(", ")}.` : `Nothing was added from ${name}.`;
    logAI("Ingesting Discovery", text);
    notify(outcome.added || outcome.updated ? `${text} They are in the timeline and discovery lists.` : text, outcome.added || outcome.updated ? "success" : "info");
    return { added: outcome.added, updated: outcome.updated, skipped: outcome.skipped };
  } catch (err) {
    logAI("Error", `Couldn't ingest ${name}: ${err.message}`);
    notify(`Couldn't ingest ${name}: ${err.message}`, "error");
    return { error: err.message };
  } finally {
    window.discoveryIngestRunning = false;
    releaseCaseHistory();
  }
}
