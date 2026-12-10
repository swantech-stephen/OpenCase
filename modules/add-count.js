// Function Module: addCount
window.addCount = function addCount() {
  const title = document.getElementById("new-count-title")?.value.trim() || "";
  const description = document.getElementById("new-count-description")?.value.trim() || "";
  const answer = document.getElementById("new-count-answer")?.value.trim() || "";
  if (!title && !description) {
    notify("Name the count or say what it is about before adding it.", "error");
    revealInWorkspace(document.getElementById("new-count-title"))?.focus();
    return;
  }
  const servedBy = PartySide.normalizeSide(document.getElementById("new-count-side")?.value, PartySide.defaultSide("counts", caseData.partyRole, "manual"));
  caseData.counts.push({ id: newCountId(), title, description, answer, servedBy });
  refreshCounts();
  revealInWorkspace(document.getElementById("new-count-title"))?.focus();
}
