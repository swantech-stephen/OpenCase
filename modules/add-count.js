// Function Module: addCount
window.addCount = function addCount() {
  const title = document.getElementById("new-count-title")?.value.trim() || "";
  const description = document.getElementById("new-count-description")?.value.trim() || "";
  const answer = document.getElementById("new-count-answer")?.value.trim() || "";
  if (!title && !description) {
    notify("Name the count or say what it is about before adding it.", "error");
    document.getElementById("new-count-title")?.focus();
    return;
  }
  caseData.counts.push({ id: newCountId(), title, description, answer });
  refreshCounts();
  document.getElementById("new-count-title")?.focus();
}
