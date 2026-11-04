// Function Module: moveDiscoveryItem
window.moveDiscoveryItem = function moveDiscoveryItem(kind, index, direction) {
  const items = caseData[kind];
  if (!items) return;
  const target = visibleNeighbor(kind, items, index, direction);
  if (target < 0) return;
  [items[index], items[target]] = [items[target], items[index]];
  refreshDiscoverySet(kind);
}
