// Function Module: servedOnField
/** The "Date served" input for an item form. `value` is "YYYY-MM-DD" or blank. */
window.servedOnField = function servedOnField(id, value) {
  const days = DiscoveryResponse.responseDays(caseData.caseInfo);
  return `
    <div class="field discovery-field">
      <label class="field-label" for="${esc(id)}">Date served (optional)</label>
      <input id="${esc(id)}" type="date" class="field-input" value="${esc(DiscoveryResponse.parseDate(value))}" />
      <small class="muted">Our response is due ${days} ${days === 1 ? "day" : "days"} after this date. Change the number of days in Case details.</small>
    </div>`;
}
