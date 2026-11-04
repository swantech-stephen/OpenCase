// Function Module: handleUserSubmit
window.handleUserSubmit = async function handleUserSubmit() {
  const inputEl = document.getElementById("userInput");
  const answer = inputEl?.value.trim();
  if (!answer) {
    notify("Type an answer first.", "error");
    inputEl?.focus();
    return;
  }

  const question = document.getElementById("aiQuestionText")?.innerText || "";
  if (!Array.isArray(caseData.arguments)) caseData.arguments = [];
  caseData.arguments.push({ question, answer, answeredAt: new Date().toISOString() });
  saveCaseState();

  inputEl.value = "";
  document.getElementById("aiPromptBox")?.classList.add("hidden");
  logAI("Answer Recorded", answer);
  await runOrchestrator({ type: "USER_ANSWER", question, answer });
}
