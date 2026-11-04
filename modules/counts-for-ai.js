// Function Module: countsForAi
window.countsForAi = function countsForAi() {
  return (caseData.counts || []).map((count, idx) => ({
    number: idx + 1,
    title: count.title,
    description: count.description,
    answer: count.answer
  }));
}
