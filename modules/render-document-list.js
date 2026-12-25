// Function Module: renderDocumentList
// The left sidebar's one list of uploaded documents (issue #82): evidence, the other side's answer and discovery
// documents, each tagged with what it is plus any custom tags. A toolbar filters by category or custom tag and
// sorts. The cards come from exhibitCardHtml, answerCardHtml and discoveryCardHtml; which ones show, and in what
// order, comes from DocumentList (document-list.js); the documents themselves from CaseDocs (case-documents.js).
window.renderDocumentList = function renderDocumentList() {
  const listEl = document.getElementById("documentList");
  if (!listEl) return;

  // Runs first: it also brings each exhibit's Bates range up to date for the cards
  const exhibitBars = exhibitListBarsHtml();

  const all = DocumentList.items(caseData);
  const tags = CaseDocs.tagSummary(caseData).filter(t => !t.standard);
  restoreDocumentLayout();
  const view = DocumentList.normalizeView(documentView, tags.map(t => t.name));
  document.getElementById("app-container")?.classList.toggle("left-wide", view.wide);
  listEl.dataset.layout = view.layout;
  listEl.dataset.size = view.size;
  documentView = view;
  const shown = DocumentList.arrange(all, view);

  const toolbarEl = document.getElementById("documentToolbar");
  if (toolbarEl) toolbarEl.innerHTML = all.length ? documentToolbarHtml(view, DocumentList.counts(all), tags, shown.length) : "";

  if (!all.length) {
    listEl.innerHTML = `<p class="panel-hint" style="margin-top: 12px;">No documents yet.</p>`;
    return;
  }

  // The Bates and metadata bars belong to evidence and discovery; show them with documents of that kind
  const bars = (shown.some(i => i.kind === "exhibit") ? exhibitBars : "")
    + (shown.some(i => i.kind === "discovery") ? discoveryListBarsHtml() : "");

  const exhibits = CaseDocs.exhibits(caseData);
  const discovery = CaseDocs.discovery(caseData);
  window.duplicateGroupsCache = DuplicateFiles.groups(caseData);   // read by duplicateNoteHtml while the cards draw
  const cardOf = item => {
    if (item.kind === "exhibit") return exhibitCardHtml(exhibits[item.index], item.index);
    if (item.kind === "answer") return answerCardHtml();
    if (item.kind === "complaint") return complaintCardHtml();
    return discoveryCardHtml(discovery[item.index], item.index);
  };
  // List, Grid and Pages draw a line or tiles for each document; the one that is open has its full card under it
  const cards = view.layout === "cards"
    ? shown.map(cardOf).join("")
    : shown.length ? `<div class="doc-tiles doc-tiles-${view.layout}">${shown.map(item => documentTileHtml(item, view) + (view.open === DocumentList.keyOf(item) ? `<div class="doc-open-card">${cardOf(item)}</div>` : "")).join("")}</div>` : "";

  listEl.innerHTML = bars + (cards || `<p class="panel-hint" style="margin-top: 12px;">No documents match this filter.</p>`);
  hydratePageImages(listEl); // page thumbnails get their images here, not in the HTML (issue #70)
  fillLazyPages(listEl);     // large cases: page cards are drawn as they near the screen (issue #179)
}

/**
 * Category filters with counts, then a filter for each custom tag, the sort menu, Manage tags, and Expand all /
 * Collapse all for the cards on screen.
 */
window.documentToolbarHtml = function documentToolbarHtml(view, counts, tags, shownCount) {
  // A category with nothing in it (Answer, Discovery, Complaint), or one that holds everything, is a court tool:
  // a records matter shows All and the person's own tags
  const courtOnly = (value, isTag) => !isTag && value !== "all" && view.filter !== value && (!counts[value] || counts[value] === counts.all);
  const filterBtn = (value, text, extraClass = "") => `<button type="button"${courtOnly(value, !!extraClass) ? " data-court" : ""} class="btn-action side-filter-btn${extraClass}" aria-pressed="${view.filter === value}" data-filter="${esc(value)}" onclick="setDocumentFilter(this.dataset.filter)">${text}</button>`;
  const categoryFilters = [["all", "All", counts.all], ...DocumentList.CATEGORIES.map(c => [c.kind, c.short, counts[c.kind] || 0])]
    .map(([value, text, n]) => filterBtn(value, `${esc(text)} (${n})`)).join("");
  const tagFilters = tags
    .map(t => filterBtn(DocumentList.tagFilter(t.name), `${esc(t.name)} (${t.count})`, ` doc-tag-filter doc-tag-${esc(t.color)}`)).join("");

  return `
    <div class="side-filter document-filter" role="group" aria-label="Show documents by category">${categoryFilters}</div>
    ${tagFilters ? `<div class="side-filter document-filter" role="group" aria-label="Show documents by tag">${tagFilters}</div>` : ""}
    <div class="document-toolbar-row">
      <label class="document-sort">
        <span class="field-label">Sort by</span>
        <select class="field-input" onchange="setDocumentSort(this.value)">
          ${DocumentList.SORTS.map(s => `<option value="${s.value}"${view.sort === s.value ? " selected" : ""}>${s.label}</option>`).join("")}
        </select>
      </label>
      <span class="document-layout" role="group" aria-label="Show documents as">
        ${DocumentList.LAYOUTS.map(l => `<button type="button" class="btn-action document-layout-btn" aria-pressed="${view.layout === l.value}" title="${esc(l.hint)}" onclick="setDocumentLayout('${l.value}')">${esc(l.label)}</button>`).join("")}
      </span>
      ${view.layout === "grid" || view.layout === "pages" ? `<label class="document-sort document-size"><span class="field-label">Tiles</span>
        <select class="field-input" aria-label="Tile size" onchange="setDocumentTileSize(this.value)">${DocumentList.SIZES.map(s => `<option value="${s.value}"${view.size === s.value ? " selected" : ""}>${s.label}</option>`).join("")}</select></label>` : ""}
      <button type="button" class="btn-action document-wide-btn" aria-pressed="${view.wide}" onclick="toggleDocumentWide()" title="Make this panel wider, for more across">${view.wide ? "Narrower" : "Wider"}</button>
      <span class="collapse-all-actions">
        ${tags.length ? `<button type="button" class="btn-action" onclick="openTagManager()" title="Rename, recolor or delete custom tags">${icon("tag")} Manage tags</button>` : ""}
        ${shownCount > 1 && view.layout === "cards" ? `<button type="button" class="btn-action" onclick="setAllDocumentsCollapsed(false)">Expand all</button><button type="button" class="btn-action" onclick="setAllDocumentsCollapsed(true)">Collapse all</button>` : ""}
      </span>
    </div>
  `;
}
