// Function Module: moveDiscoveryItem
window.moveDiscoveryItem = function moveDiscoveryItem(kind, index, direction) {
  const items = caseData[kind];
  const target = index + direction;
  if (!items || target < 0 || target >= items.length) return;
  [items[index], items[target]] = [items[target], items[index]];
  refreshDiscoverySet(kind);
}
