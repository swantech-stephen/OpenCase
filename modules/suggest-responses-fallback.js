// Function Module: suggestResponsesFallback
/** Says why suggested responses didn't happen and points to writing them in the list, which needs no AI model. */
window.suggestResponsesFallback = async function suggestResponsesFallback(kind, reason) {
  const k = DiscoveryResponse.KINDS[kind];
  const choice = await openDialog({
    title: "Suggested responses aren't available",
    message: `${reason}\n\nYou can still write the responses yourself in the ${k.plural} list, then create the document as usual.`,
    actions: [
      { label: "Close", value: "cancel" },
      { label: "Fill them in", value: "fill", variant: "primary" }
    ]
  });
  if (choice === "fill") goToResponses(kind);
}
