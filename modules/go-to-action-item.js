// Function Module: goToActionItem
/** Scrolls to an item in its list and highlights it. Switches the list to show all items first if a filter hides it. */
window.goToActionItem = function goToActionItem(kind, index) {
  const containerId = kind === "timeline" ? "timelineList" : kind === "counts" ? "countsList" : DISCOVERY_SETS[kind]?.containerId;
  const container = containerId && document.getElementById(containerId);
  if (!container) return;

  // The list shows only the items its side filter allows, so show them all to be sure this one is there
  if ((sideFilters[kind] || "all") !== "all") setSideFilter(kind, "all");

  const row = container.querySelectorAll(":scope > .timeline-item")[index];
  if (!row) return;

  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  revealInWorkspace(row);
  row.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  row.classList.add("action-highlight");
  setTimeout(() => row.classList.remove("action-highlight"), 2600);
}
