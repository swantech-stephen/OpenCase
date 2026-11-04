// Function Module: visibleNeighbor
/**
 * The index an item swaps with when moved up (-1) or down (1) in the list being shown. With a side filter on,
 * that is the next item on the same side, so a move always changes what the user sees. Returns -1 at the end.
 */
window.visibleNeighbor = function visibleNeighbor(listKey, items, index, direction) {
  const filter = sideFilters[listKey] || "all";
  for (let i = index + direction; i >= 0 && i < items.length; i += direction) {
    if (filter === "all" || PartySide.filterBySide([items[i]], filter, caseData.partyRole).length) return i;
  }
  return -1;
}
