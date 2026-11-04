// Function Module: sideFilterBar
/** All / Ours / Other side's buttons above a list. `listKey` is "timeline", "counts" or a discovery kind. */
window.sideFilterBar = function sideFilterBar(listKey, items) {
  const counts = PartySide.sideCounts(items, caseData.partyRole);
  const current = sideFilters[listKey] || "all";
  const choices = [
    ["all", "All", counts.all],
    ["ours", "Ours", counts.ours],
    ["theirs", "Other side's", counts.theirs]
  ];
  return `
    <div class="side-filter" role="group" aria-label="Show items by side">
      ${choices.map(([value, text, n]) => `<button type="button" class="btn-action side-filter-btn" aria-pressed="${current === value}" onclick="setSideFilter('${listKey}', '${value}')">${text} (${n})</button>`).join("")}
    </div>
  `;
}
