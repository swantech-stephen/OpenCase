// Function Module: suggestDiscoveryResponses
/**
 * "Suggest responses": asks the AI for proposed responses to the other side's unanswered items of one kind and
 * shows them in a review dialog. Nothing is written until the user applies them. Resolves with the number of
 * responses written, or null if nothing was proposed or the review was closed.
 */
window.suggestDiscoveryResponses = async function suggestDiscoveryResponses(kind) {
  if (!DiscoveryResponse.isKind(kind) || responseDraftRunning[kind]) return null;
  const k = DiscoveryResponse.KINDS[kind];

  const open = DiscoveryResponse.unanswered(caseData, kind);
  if (open.length === 0) {
    notify(`Every ${k.noun} from the other side already has a response.`, "info");
    return null;
  }
  if (!aiAvailable) {
    await suggestResponsesFallback(kind, "No AI model is connected. Choose a provider in AI settings to get suggested responses.");
    return null;
  }
  if (ResponseAI.isEmptyContext(ResponseAI.buildContext(caseData))) {
    notify("Add counts, timeline events or exhibits first, so there is something to base the responses on.", "error");
    return null;
  }

  responseDraftRunning[kind] = true;
  try {
    logAI("Suggesting Responses", `Asking for responses to ${Math.min(open.length, ResponseAI.MAX_REQUESTS)} ${open.length === 1 ? k.noun : k.plural} based on the counts, timeline and exhibits…`);
    const result = await ResponseAI.draftResponses({
      kind,
      caseData,
      ask: (messages, responseFormat) => streamFetchJSON({
        model: MODEL_NAME,
        messages,
        temperature: 0.3,
        response_format: responseFormat
      }, `Suggesting responses to ${k.plural}`)
    });

    if (result.items.length === 0) {
      logAI("Suggesting Responses", "The AI's reply had no usable responses.");
      notify("The AI had no responses it could support from the case. Fill them in yourself.", "info");
      return null;
    }

    logAI("Suggesting Responses", `${result.items.length} proposed ${result.items.length === 1 ? "response" : "responses"} to review.`);
    const applied = await reviewSuggestedResponses(kind, result);
    if (applied === null) {
      logAI("Suggesting Responses", "Review closed. Nothing was written.");
      return null;
    }
    logAI("Suggesting Responses", `Wrote ${applied} of ${result.items.length} proposed responses.`);
    notify(applied ? `Added ${applied} ${applied === 1 ? "response" : "responses"} to the list.` : "No responses were added.", applied ? "success" : "info");
    return applied;
  } catch (err) {
    logAI("Error", `Couldn't suggest responses: ${err.message}`);
    await suggestResponsesFallback(kind, `Couldn't get suggested responses: ${err.message}`);
    return null;
  } finally {
    responseDraftRunning[kind] = false;
  }
}
