// Function Module: pageViewButton, pageViewThumbAttrs, pagePreviewHtml
// Markup the render modules drop into a page card to open the page viewer (see open-page-viewer.js).

/** The "View" icon button for a page card's action row. */
window.pageViewButton = function pageViewButton(kind, docIdx, pageIdx, label) {
  const text = `View ${label} full size`;
  return `<button type="button" class="btn-action btn-icon" data-page-view="${kind}:${docIdx}:${pageIdx}" onclick="openPageViewer('${kind}', ${docIdx}, ${pageIdx}, this)" title="${esc(text)}" aria-label="${esc(text)}" aria-haspopup="dialog">${icon("expand")}</button>`;
}

/** Attributes that make a thumbnail or text preview open the viewer when clicked. */
window.pageViewThumbAttrs = function pageViewThumbAttrs(kind, docIdx, pageIdx) {
  return `data-page-thumb onclick="openPageViewer('${kind}', ${docIdx}, ${pageIdx}, this)" title="Click to view full size"`;
}

/** The small thumbnail (or text preview) of a page, clickable. */
window.pagePreviewHtml = function pagePreviewHtml(kind, docIdx, pageIdx, page, label) {
  const attrs = pageViewThumbAttrs(kind, docIdx, pageIdx);
  // The image itself is filled in after the render by hydratePageImages (page-image-urls.js, issue #70)
  if (page.imageBase64) return `<img class="page-thumb" data-page-img="${kind}:${docIdx}:${pageIdx}" alt="${esc(label)}" ${attrs} />`;
  const preview = page.textExtract || page.rawText || "";
  return preview ? `<p class="page-text" ${attrs}>${esc(preview)}</p>` : "";
}
