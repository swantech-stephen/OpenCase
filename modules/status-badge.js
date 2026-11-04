// Function Module: statusBadge
// --- Review dialog -----------------------------------------------------------------------------

window.statusBadge = function statusBadge(status) {
  return `<span class="badge ${TIMELINE_STATUS_BADGES[status] || ""}">${esc(TIMELINE_STATUS_LABELS[status] || status)}</span>`;
}
