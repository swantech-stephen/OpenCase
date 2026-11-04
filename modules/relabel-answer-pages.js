// Function Module: relabelAnswerPages
window.relabelAnswerPages = function relabelAnswerPages() {
  (caseData.answer?.pages || []).forEach((page, idx) => { page.pageLabel = `Answer, Pg ${idx + 1}`; });
}
