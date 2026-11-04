// Function Module: moveTimelineItem
window.moveTimelineItem = function moveTimelineItem(index, direction) {
  if (!caseData.timeline) return;

  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= caseData.timeline.length) return;

  // Swap positions
  const temp = caseData.timeline[index];
  caseData.timeline[index] = caseData.timeline[targetIndex];
  caseData.timeline[targetIndex] = temp;

   
  renderTimeline();
}
