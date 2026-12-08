// Function Module: autoReadAnswer
/** Runs after files are added to the answer drop zone. Quiet when there is nothing to do or no AI. */
window.autoReadAnswer = async function autoReadAnswer() {
  if (!CaseDocs.answer(caseData)?.pages?.length) return;
  if (!aiAvailable) {
    notify("Answer added. Connect an AI model in AI settings, then choose Read the answer to update the timeline and counts.", "info");
    return;
  }
  await readTheAnswer({ auto: true });
}
