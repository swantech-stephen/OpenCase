// Function Module: saveCount
window.saveCount = function saveCount(index) {
  const count = caseData.counts?.[index];
  if (!count) return;
  const title = document.getElementById("edit-count-title")?.value.trim() || "";
  const description = document.getElementById("edit-count-description")?.value.trim() || "";
  if (!title && !description) {
    notify("The count can't be empty. Delete it instead if it's no longer needed.", "error");
    return;
  }
  count.title = title;
  count.description = description;
  count.answer = document.getElementById("edit-count-answer")?.value.trim() || "";
  count.servedBy = PartySide.normalizeSide(document.getElementById("edit-count-side")?.value, count.servedBy);
  const filedEl = document.getElementById("edit-count-filed");
  if (filedEl) count.filed = filedEl.checked;
  editingState = null;
  refreshCounts();
}
