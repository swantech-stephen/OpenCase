// Function Module: fillMissingAnswerText
/** Transcribes the answer's scanned pages (see fillMissingDocText). Returns { pages: [page numbers left without text], reason }. */
window.fillMissingAnswerText = async function fillMissingAnswerText(answer) {
  return fillMissingDocText(answer, "Answer");
}
