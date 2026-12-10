// Function Module: suggestEvidenceForRequest — the "Suggest evidence" button on each of their requests for
// production. Opens the chat in Agent mode and asks it to suggest the exhibits (and pages) that answer that one
// request. The suggestions then wait for you in Evidence → Produce evidence.
window.suggestEvidenceForRequest = function suggestEvidenceForRequest(index) {
  const item = caseData.documentRequests?.[index];
  if (!item) return;
  const entry = DiscoveryResponse.entries(caseData, "documentRequests").find(e => e.index === index);
  const number = entry ? entry.number : index + 1;
  const text = String(item.text || "").replace(/\s+/g, " ").trim();
  const quoted = text.length > 300 ? `${text.slice(0, 300)}…` : text;
  if (!chatWidgetState.open) openChatWidget();
  if (ChatAgent.normalizeMode(chatWidgetState.mode) !== "agent") setChatMode("agent");
  sendQuickChatMessage(
    `Suggest the evidence for their RFP ${number}${quoted ? ` ("${quoted}")` : ""}. ` +
    "Read the exhibits that might answer it and suggest each one that does, with a one-line reason; for a long exhibit, " +
    "name just the pages that answer. Don't explain your choices in the chat (the reasons show with each suggestion): " +
    "when you've made the suggestions, reply only \"Done.\", or \"Done. Nothing responsive found.\" if nothing answers it."
  );
};
