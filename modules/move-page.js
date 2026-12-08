// Function Module: movePage
window.movePage = function movePage(exIndex, pageIndex, direction) {
  const pages = CaseDocs.exhibits(caseData)[exIndex].pages;
  const newIndex = pageIndex + direction;
  if (newIndex < 0 || newIndex >= pages.length) return;

  const temp = pages[pageIndex];
  pages[pageIndex] = pages[newIndex];
  pages[newIndex] = temp;

  reindexExhibits();
   
  renderExhibits();
}
