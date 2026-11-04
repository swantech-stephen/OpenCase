// Function Module: moveCount
window.moveCount = function moveCount(index, direction) {
  const items = caseData.counts;
  const target = index + direction;
  if (!items || target < 0 || target >= items.length) return;
  [items[index], items[target]] = [items[target], items[index]];
  if (editingState?.category === "counts") editingState = null;
  refreshCounts();
}
