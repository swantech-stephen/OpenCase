// Function Module: setSideFilter
window.setSideFilter = function setSideFilter(listKey, value) {
  sideFilters[listKey] = value;
  editingState = null;
  if (listKey === "timeline") renderTimeline();
  else if (listKey === "counts") { renderCounts(); applyAiAvailability(); }
  else renderDiscoverySet(listKey);
}
