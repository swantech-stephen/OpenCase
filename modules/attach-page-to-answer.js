// Function Module: attachPageToAnswer
window.attachPageToAnswer = function attachPageToAnswer(file, pagePayload) {
  if (!caseData.answer) {
    caseData.answer = {
      id: "Answer",
      userDescription: "",
      attorneyDescription: "",
      description: `Answer document: ${file.name}`,
      pages: []
    };
  }
  if (!Array.isArray(caseData.answer.pages)) caseData.answer.pages = [];

  pagePayload.pageLabel = `Answer, Pg ${caseData.answer.pages.length + 1}`;
  caseData.answer.pages.push(pagePayload);
  renderAll();
}
