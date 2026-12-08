// Function Module: renderDocumentList
// The left sidebar's one list of exhibits, the other side's answer and discovery documents (issue #82), with a
// toolbar to filter by category and sort. The cards come from exhibitCardHtml, answerCardHtml and
// discoveryCardHtml; which ones show, and in what order, comes from DocumentList (document-list.js).
window.renderDocumentList = function renderDocumentList() {
  const listEl = document.getElementById("documentList");
  if (!listEl) return;

  // Runs first: it also brings each exhibit's Bates range up to date for the cards
  const exhibitBars = exhibitListBarsHtml();

  const all = DocumentList.items(caseData);
  const view = DocumentList.normalizeView(documentView);
  documentView = view;
  const shown = DocumentList.arrange(all, view);
  const counts = DocumentList.counts(all);

  const toolbarEl = document.getElementById("documentToolbar");
  if (toolbarEl) toolbarEl.innerHTML = all.length ? documentToolbarHtml(view, counts, shown.length) : "";

  if (!all.length) {
    listEl.innerHTML = `<p class="panel-hint" style="margin-top: 12px;">No documents yet.</p>`;
    return;
  }

  const showsExhibits = view.filter === "all" || view.filter === "exhibit";
  const showsDiscovery = view.filter === "all" || view.filter === "discovery";
  const bars = (showsExhibits ? exhibitBars : "") + (showsDiscovery ? discoveryListBarsHtml() : "");

  const cards = shown.map(item => {
    if (item.kind === "exhibit") return exhibitCardHtml(caseData.exhibits[item.index], item.index);
    if (item.kind === "answer") return answerCardHtml();
    return discoveryCardHtml(caseData.discoveryFiles[item.index], item.index);
  }).join("");

  const category = DocumentList.CATEGORIES.find(c => c.kind === view.filter);
  listEl.innerHTML = bars + (cards || `<p class="panel-hint" style="margin-top: 12px;">No ${esc(category ? category.short.toLowerCase() : "")} documents yet.</p>`);
}

/** Filter buttons with counts, the sort menu, and Expand all / Collapse all for the cards on screen. */
window.documentToolbarHtml = function documentToolbarHtml(view, counts, shownCount) {
  const filters = [["all", "All"], ...DocumentList.CATEGORIES.map(c => [c.kind, c.short])];
  return `
    <div class="side-filter document-filter" role="group" aria-label="Show documents by category">
      ${filters.map(([value, text]) => `<button type="button" class="btn-action side-filter-btn" aria-pressed="${view.filter === value}" onclick="setDocumentFilter('${value}')">${text} (${counts[value] || 0})</button>`).join("")}
    </div>
    <div class="document-toolbar-row">
      <label class="document-sort">
        <span class="field-label">Sort by</span>
        <select class="field-input" onchange="setDocumentSort(this.value)">
          ${DocumentList.SORTS.map(s => `<option value="${s.value}"${view.sort === s.value ? " selected" : ""}>${s.label}</option>`).join("")}
        </select>
      </label>
      ${shownCount > 1 ? `<span class="collapse-all-actions"><button type="button" class="btn-action" onclick="setAllDocumentsCollapsed(false)">Expand all</button><button type="button" class="btn-action" onclick="setAllDocumentsCollapsed(true)">Collapse all</button></span>` : ""}
    </div>
  `;
}
