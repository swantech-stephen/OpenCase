// Function Module: reindexExhibits
window.reindexExhibits = function reindexExhibits() {
  caseData.exhibits.forEach((ex, idx) => {
    ex.id = `Exhibit ${idx + 1}`;
    if (Array.isArray(ex.pages)) {
      ex.pages.forEach((pg, pIdx) => {
        pg.pageLabel = `${ex.id}, Pg ${pIdx + 1}`;
      });
    }
  });
}
