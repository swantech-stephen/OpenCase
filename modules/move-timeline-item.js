// Function Module: moveTimelineItem
window.moveTimelineItem = function moveTimelineItem(index, direction) {
  if (!caseData.timeline) return;

  const targetIndex = visibleNeighbor("timeline", caseData.timeline, index, direction);
  if (targetIndex < 0) return;

  // Swap positions
  const temp = caseData.timeline[index];
  caseData.timeline[index] = caseData.timeline[targetIndex];
  caseData.timeline[targetIndex] = temp;

   
  renderTimeline();
}
