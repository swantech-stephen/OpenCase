// Function Module: relabelAnswerPages
window.relabelAnswerPages = function relabelAnswerPages() {
  (CaseDocs.answer(caseData)?.pages || []).forEach((page, idx) => { page.pageLabel = `Answer, Pg ${idx + 1}`; });
}
