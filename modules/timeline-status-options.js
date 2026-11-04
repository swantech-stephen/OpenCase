// Function Module: timelineStatusOptions
window.timelineStatusOptions = function timelineStatusOptions(selected) {
  return Object.entries(TIMELINE_STATUS_LABELS)
    .map(([value, label]) => `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`)
    .join("");
}
