// Function Module: documentTileHtml
// The document list drawn small (render-document-list.js): one line for a document (List), a tile with its first
// page (Grid), or a tile for every page (Pages). A tile's picture opens the page full size; its name opens the
// document's full card in place, where everything the Cards view has is.

/** The document a list item stands for */
window.documentOfItem = function documentOfItem(item) {
  if (item.kind === "exhibit") return CaseDocs.exhibits(caseData)[item.index];
  if (item.kind === "discovery") return CaseDocs.discovery(caseData)[item.index];
  return item.kind === "answer" ? CaseDocs.answer(caseData) : CaseDocs.complaint?.(caseData) || pageViewerSource(item.kind, item.index);
};

/** One line of what a document is: the person's description, else the AI's, else the file's name */
window.documentBlurb = function documentBlurb(doc) {
  const d = doc || {};
  return String(d.userDescription || d.description || d.name || (d.pages && d.pages[0] && d.pages[0].sourceFile) || "").replace(/\s+/g, " ").trim();
};

window.documentTileHtml = function documentTileHtml(item, view) {
  const doc = documentOfItem(item) || {};
  const pages = Array.isArray(doc.pages) ? doc.pages : [];
  const key = DocumentList.keyOf(item);
  const open = view.open === key;
  const name = MatterType.docLabel(caseData, item.label);
  const blurb = documentBlurb(doc);
  const category = DocumentList.CATEGORIES.find(c => c.kind === item.kind) || DocumentList.CATEGORIES[0];
  const count = `${pages.length} page${pages.length === 1 ? "" : "s"}`;
  const tags = item.tags.map(t => `<span class="doc-tile-tag">${esc(t)}</span>`).join("");
  const nameBtn = `<button type="button" class="doc-tile-name" aria-expanded="${open}" onclick="toggleDocumentOpen('${key}')" title="${open ? "Close" : "Open"} ${esc(name)}'s card">${esc(name)}</button>`;
  const thumb = (pIdx, label) => pages[pIdx]
    ? (pagePreviewHtml(item.kind, item.index, pIdx, pages[pIdx], label) || `<button type="button" class="doc-tile-blank" ${pageViewThumbAttrs(item.kind, item.index, pIdx)}>${icon("file")}</button>`)
    : `<span class="doc-tile-blank">${icon("file")}</span>`;

  if (view.layout === "list") {
    return `<div class="doc-row doc-kind-${category.tag}${open ? " is-open" : ""}" data-doc-key="${key}">
      ${nameBtn}<span class="doc-row-blurb" title="${esc(blurb)}">${esc(blurb)}</span>${tags}<span class="doc-row-count muted">${count}</span>
      ${pages.length ? pageViewButton(item.kind, item.index, 0, name) : ""}
    </div>`;
  }
  if (view.layout === "pages") {
    return pages.map((p, pIdx) => {
      const label = `${name}, ${MatterType.docLabel(caseData, p.pageLabel || `Pg ${pIdx + 1}`)}`;
      return `<div class="doc-tile doc-kind-${category.tag}${open ? " is-open" : ""}" data-doc-key="${key}" data-doc-page="${pIdx}">
        <div class="doc-tile-thumb">${thumb(pIdx, label)}</div>
        <div class="doc-tile-foot">${pIdx === 0 ? nameBtn : `<span class="doc-tile-name is-quiet">${esc(name)}</span>`}<span class="muted">${pIdx + 1}/${pages.length}</span></div>
      </div>`;
    }).join("") || `<div class="doc-tile doc-kind-${category.tag}" data-doc-key="${key}"><div class="doc-tile-thumb">${thumb(0, name)}</div><div class="doc-tile-foot">${nameBtn}<span class="muted">${count}</span></div></div>`;
  }
  return `<div class="doc-tile doc-kind-${category.tag}${open ? " is-open" : ""}" data-doc-key="${key}">
    <div class="doc-tile-thumb">${thumb(0, name)}${pages.length > 1 ? `<span class="doc-tile-count">${pages.length}</span>` : ""}</div>
    <div class="doc-tile-foot">${nameBtn}</div>
    ${blurb ? `<p class="doc-tile-blurb" title="${esc(blurb)}">${esc(blurb)}</p>` : ""}
    ${tags ? `<div class="doc-tile-tags">${tags}</div>` : ""}
  </div>`;
};
