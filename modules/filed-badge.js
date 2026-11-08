// Function Module: filedBadge
/**
 * Renders a "Filed" badge with a lock icon when an item is locked/filed.
 */
window.filedBadge = function filedBadge(item) {
  if (!item || !item.filed) return "";
  return `<span class="badge badge-filed" title="Marked as filed with court or received from clerk (locked against edits)">${icon("lock")} Filed</span>`;
};
