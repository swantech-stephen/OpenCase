// Function Module: discoveryDraftFallback
/** Says why AI drafting didn't happen and points to the template route, which doesn't need an AI model. */
window.discoveryDraftFallback = async function discoveryDraftFallback(kind, reason) {
  const k = DiscoveryAI.KINDS[kind];
  const empty = (caseData[kind] || []).length === 0;
  const choice = await openDialog({
    title: "AI draft isn't available",
    message: empty
      ? `${reason}\n\nYou can still start from the standard ${k.plural}, or write your own and create the document as usual.`
      : `${reason}\n\nThe ${k.plural} you have still work: edit them in the list and create the document as usual.`,
    actions: empty
      ? [{ label: "Close", value: "cancel" }, { label: `Add standard ${k.plural}`, value: "standard", variant: "primary" }]
      : [{ label: "Close", value: "cancel", variant: "primary" }]
  });
  if (choice === "standard") addStandardDiscoveryItems(kind);
}
