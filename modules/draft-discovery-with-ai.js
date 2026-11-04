// Function Module: draftDiscoveryWithAI
/** Starts from the "AI draft" button above a discovery list. kind is "interrogatories" or "documentRequests". */
window.draftDiscoveryWithAI = async function draftDiscoveryWithAI(kind) {
  const k = DiscoveryAI.KINDS[kind];
  if (!k || discoveryDraftRunning[kind]) return;

  if (!aiAvailable) {
    await discoveryDraftFallback(kind, "No AI model is connected. Choose a provider in AI settings to draft with AI.");
    return;
  }
  if (DiscoveryAI.isEmptyContext(DiscoveryAI.buildContext(caseData))) {
    notify(`Add counts, timeline events or exhibits first, so there is something to draft the ${k.plural} from.`, "error");
    return;
  }

  discoveryDraftRunning[kind] = true;
  try {
    logAI("Drafting Discovery", `Asking for ${k.plural} based on the counts, timeline and exhibits…`);
    const result = await DiscoveryAI.draftItems({
      kind,
      caseData,
      ask: (messages, responseFormat) => streamFetchJSON({
        model: MODEL_NAME,
        messages,
        temperature: 0.4,
        response_format: responseFormat
      }, `Drafting ${k.plural}`)
    });

    if (result.items.length === 0) {
      const why = result.duplicates.length
        ? `Everything the AI proposed repeats ${k.plural} already in the list.`
        : "The AI's reply had no usable items.";
      logAI("Drafting Discovery", why);
      notify(why, "info");
      return;
    }

    logAI("Drafting Discovery", `${result.items.length} proposed ${result.items.length === 1 ? k.noun : k.plural} to review.`);
    const added = await reviewDraftedItems(kind, result);
    if (added === null) {
      logAI("Drafting Discovery", "Review closed. Nothing was added.");
      return;
    }
    logAI("Drafting Discovery", `Added ${added} of ${result.items.length} proposed ${result.items.length === 1 ? k.noun : k.plural}.`);
    notify(added ? `Added ${added} ${added === 1 ? k.noun : k.plural} to the list.` : `No ${k.plural} were added.`, added ? "success" : "info");
  } catch (err) {
    logAI("Error", `Couldn't draft ${k.plural}: ${err.message}`);
    await discoveryDraftFallback(kind, `Couldn't draft ${k.plural} with AI: ${err.message}`);
  } finally {
    discoveryDraftRunning[kind] = false;
  }
}
