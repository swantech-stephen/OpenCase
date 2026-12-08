// Function Module: moveAnswerPage
window.moveAnswerPage = function moveAnswerPage(pageIndex, direction) {
  const pages = CaseDocs.answer(caseData)?.pages;
  const target = pageIndex + direction;
  if (!pages || target < 0 || target >= pages.length) return;
  [pages[pageIndex], pages[target]] = [pages[target], pages[pageIndex]];
  relabelAnswerPages();
  renderAll();
}
