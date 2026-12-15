// Function Module: formatDateTime
window.formatDateTime = function formatDateTime(iso) {
  const date = new Date(iso);
  return isNaN(date) ? "" : date.toLocaleString(uiLocale(), { dateStyle: "medium", timeStyle: "short" });
}
