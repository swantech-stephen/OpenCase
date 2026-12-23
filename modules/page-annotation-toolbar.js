// Function Module: pageAnnotationToolbarHtml, annotationBadge
// Markup for the page viewer's annotate toolbar (wired up by createPageAnnotator) and the small indicator
// shown on exhibit page cards. Also registers the icons they use with icon() (ICON_PATHS lives in globals.js).
Object.assign(window.ICON_PATHS, {
  annotate: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  pointer: '<path d="m4 4 7.07 17 2.51-7.39L21 11.07z"/>',
  highlight: '<rect x="3" y="8" width="18" height="8" rx="1" fill="currentColor" fill-opacity="0.35"/><path d="M3 8h18v8H3z"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="1"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  note: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  redact: '<rect x="3" y="9" width="18" height="6" rx="1" fill="currentColor"/><path d="M3 5h18M3 19h18"/>',
  clip: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M9 10h6M9 14h4"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6.7 3L3 13"/>'
});

window.pageAnnotationToolbarHtml = function pageAnnotationToolbarHtml() {
  const tool = (id, iconName, label, shortcut) =>
    `<button type="button" class="btn-action btn-icon" data-ann-tool="${id}" title="${label}" aria-label="${label}" aria-pressed="false">${icon(iconName)}</button>`;
  const swatches = Object.entries(PageAnnotations.COLORS).map(([key, c]) =>
    `<button type="button" class="pv-swatch" data-ann-color="${key}" style="--swatch: ${c.hex}" title="${c.label}" aria-label="${c.label}" aria-pressed="false"></button>`).join("");
  return `
    <div class="pv-tools-group" role="group" aria-label="Annotation tools">
      ${tool("clip", "clip", "Take a note (drag a square: its text and this page go into a Testify note)")}
      ${tool("select", "pointer", "Select (click a mark to select it)")}
      ${tool("highlight", "highlight", "Highlight (drag over text)")}
      ${tool("box", "square", "Box (drag to outline)")}
      ${tool("pen", "pen", "Pen (draw freehand)")}
      ${tool("note", "note", "Text note (click to pin a comment)")}
      ${tool("redact", "redact", "Redact (drag over what to black out when the page is produced; see Evidence → Privilege log)")}
    </div>
    <span class="pv-sep" aria-hidden="true"></span>
    <div class="pv-tools-group" role="group" aria-label="Colour">${swatches}</div>
    <span class="pv-sep" aria-hidden="true"></span>
    <div class="pv-tools-group">
      <button type="button" class="btn-action btn-icon" data-ann-action="undo" title="Undo last annotation change (Ctrl+Z)" aria-label="Undo last annotation change">${icon("undo")}</button>
      <button type="button" class="btn-action btn-icon btn-danger" data-ann-action="delete" title="Delete selected mark (Delete)" aria-label="Delete selected mark">${icon("trash")}</button>
    </div>
    <span class="pv-tools-status" data-ann-status role="status"></span>`;
};

/** Small "N marks" indicator for a page card (empty string when the page has none). */
window.annotationBadge = function annotationBadge(page) {
  const { total, notes } = PageAnnotations.summary(page);
  if (!total) return "";
  const text = `${total} annotation${total === 1 ? "" : "s"}${notes ? `, ${notes} note${notes === 1 ? "" : "s"}` : ""}`;
  return `<span class="badge badge-annotated" title="${esc(text)}">${icon("annotate")}<span class="visually-hidden">${esc(text)}</span><span aria-hidden="true">${total}</span></span>`;
};

/** The text notes of an exhibit, listed under its pages (empty string when there are none). */
window.exhibitNotesHtml = function exhibitNotesHtml(exhibit) {
  const notes = PageAnnotations.exhibitNotes(exhibit);
  if (!notes.length) return "";
  const rows = notes.map(n => {
    const label = exhibit.pages[n.pageIndex]?.pageLabel || `Pg ${n.pageIndex + 1}`;
    return `<li><span class="ann-note-ref" style="--swatch: ${PageAnnotations.hexFor(n.color)}">${esc(label)} #${n.number}</span> ${esc(n.text || "(empty note)")}</li>`;
  }).join("");
  return `<details class="exhibit-notes"><summary>${icon("note")} ${notes.length} page note${notes.length === 1 ? "" : "s"}</summary><ul>${rows}</ul></details>`;
};
