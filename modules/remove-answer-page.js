// Function Module: removeAnswerPage
window.removeAnswerPage = async function removeAnswerPage(pageIndex) {
  const answer = CaseDocs.answer(caseData);
  const pages = answer?.pages;
  if (!pages?.[pageIndex]) return;
  const isLastPage = pages.length === 1;
  const confirmed = await confirmDialog({
    title: `Delete page ${pageIndex + 1} of the answer?`,
    message: isLastPage ? "This is the only page, so the answer will be removed." : "",
    confirmLabel: "Delete page",
    danger: true
  });
  if (!confirmed) return;
  pages.splice(pageIndex, 1);
  if (pages.length === 0) CaseDocs.remove(caseData, answer);
  relabelAnswerPages();
  renderAll();
}
