// Function Module: removePage
window.removePage = async function removePage(exIndex, pageIndex) {
  const exhibit = CaseDocs.exhibits(caseData)[exIndex];
  if (!exhibit) return;
  const isLastPage = exhibit.pages.length === 1;
  const confirmed = await confirmDialog({
    title: `Delete page ${pageIndex + 1} of ${exhibit.id}?`,
    message: isLastPage ? `This is the only page, so ${exhibit.id} will be removed and later exhibits renumbered.` : "",
    confirmLabel: "Delete page",
    danger: true
  });
  if (!confirmed) return;

  exhibit.pages.splice(pageIndex, 1);

  // If no pages left, delete the entire exhibit container
  if (exhibit.pages.length === 0) {
    CaseDocs.remove(caseData, exhibit);
  }

  reindexExhibits();
  renderAll();
}
