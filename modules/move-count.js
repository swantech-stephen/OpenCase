// Function Module: moveCount
window.moveCount = function moveCount(index, direction) {
  const items = caseData.counts;
  if (!items) return;
  const target = visibleNeighbor("counts", items, index, direction);
  if (target < 0) return;
  [items[index], items[target]] = [items[target], items[index]];
  if (editingState?.category === "counts") editingState = null;
  refreshCounts();
}
