// Function Module: goToResponses
/** Shows the other side's items of one kind and opens the first one that has no response yet for editing. */
window.goToResponses = function goToResponses(kind) {
  if (!DiscoveryResponse.isKind(kind)) return;
  const listKey = DiscoveryResponse.KINDS[kind].listKey;
  const first = DiscoveryResponse.unanswered(caseData, kind)[0] || DiscoveryResponse.entries(caseData, kind)[0];
  sideFilters[listKey] = "theirs";
  if (first) editItem(listKey, first.index);
  else refreshView(listKey);

  const container = document.getElementById(listKey === "timeline" ? "timelineList" : DISCOVERY_SETS[listKey].containerId);
  const editing = container?.querySelector(".is-editing");
  if (editing || container) revealInWorkspace(editing || container);
  (editing || container)?.scrollIntoView({ behavior: "smooth", block: "center" });
  editing?.querySelector("[id$='-response']")?.focus({ preventScroll: true });
}
