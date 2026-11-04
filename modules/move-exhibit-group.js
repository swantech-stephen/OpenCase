// Function Module: moveExhibitGroup
window.moveExhibitGroup = function moveExhibitGroup(exIndex, direction) {
  const newIndex = exIndex + direction;
  if (newIndex < 0 || newIndex >= caseData.exhibits.length) return;

  const temp = caseData.exhibits[exIndex];
  caseData.exhibits[exIndex] = caseData.exhibits[newIndex];
  caseData.exhibits[newIndex] = temp;

  reindexExhibits();
   
  renderExhibits();
}
