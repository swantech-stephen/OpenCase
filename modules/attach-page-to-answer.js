// Function Module: attachPageToAnswer
// Adds an uploaded page to the other side's answer, making the answer document if the case has none yet.
window.attachPageToAnswer = function attachPageToAnswer(file, pagePayload) {
  let answer = CaseDocs.answer(caseData);
  if (!answer) {
    answer = CaseDocs.add(caseData, {
      id: "Answer",
      userDescription: "",
      attorneyDescription: "",
      description: `Answer document: ${file.name}`,
      pages: []
    }, "answer");
  }

  pagePayload.pageLabel = `Answer, Pg ${answer.pages.length + 1}`;
  answer.pages.push(pagePayload);
  renderAll();
}
