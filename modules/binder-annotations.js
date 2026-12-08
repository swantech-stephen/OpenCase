// Function Module: binderPageAnnotations, binderAnnotationCss, binderAnnotationControls, binderAnnotationScript
// Exhibit page annotations in the printable binder. Highlights, boxes and pen strokes are drawn over the page image
// (an SVG in page-normalized coordinates, so they line up at any print size); text notes are numbered pins plus a short
// list under the image. The binder's toolbar toggles each group before printing: marks default on, notes default off.

/**
 * @returns {{ wrap(imgHtml: string): string, notes: string, count: number }}
 *   wrap puts the page <img> in a frame carrying the marks; notes is the numbered list (both "" when the page has none)
 */
window.binderPageAnnotations = function binderPageAnnotations(page) {
  const list = Array.isArray(page?.annotations) ? page.annotations : [];
  if (!list.length) return { wrap: (imgHtml) => imgHtml, notes: "", count: 0 };
  const notes = PageAnnotations.notesOf(page);
  const marks = PageAnnotations.svgMarkup(list, 1000, 1000);
  const pins = notes.map((n, i) =>
    `<span class="ann-pin" style="left:${(n.x * 100).toFixed(2)}%; top:${(n.y * 100).toFixed(2)}%; border-color:${PageAnnotations.hexFor(n.color)}">${i + 1}</span>`).join("");
  const noteList = notes.length
    ? `<ol class="ann-note-list">${notes.map(n => `<li style="border-color:${PageAnnotations.hexFor(n.color)}">${esc(n.text || "(empty note)")}</li>`).join("")}</ol>`
    : "";
  return {
    count: list.length,
    notes: noteList,
    wrap: (imgHtml) => `<div class="ann-frame">${imgHtml}${marks ? `<svg class="ann-marks" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${marks}</svg>` : ""}${pins}</div>`
  };
}

window.binderAnnotationCss = function binderAnnotationCss() {
  return `
        /* Page annotations (highlights, boxes, pen, notes) */
        .ann-frame { position: relative; display: inline-block; max-width: 100%; line-height: 0; border: 1px solid #ccc; }
        .img-wrapper .ann-frame img { border: 0; }
        .ann-marks { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; }
        .ann-marks .ann-box, .ann-marks .ann-pen { vector-effect: non-scaling-stroke; stroke-width: 2.5px; }
        .ann-marks .ann-highlight { mix-blend-mode: multiply; }
        .ann-marks, .ann-pin, .ann-note-list li { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .ann-pin { position: absolute; transform: translate(-50%, -50%); min-width: 15px; height: 15px; box-sizing: border-box; border: 2px solid #000; border-radius: 50%; background: #fff; color: #000; font: bold 8pt/11px Arial, sans-serif; text-align: center; }
        .ann-note-list { margin: 4px 0 0; padding-left: 22px; font-size: 8.5pt; line-height: 1.3; max-height: 1.5in; overflow: hidden; }
        .ann-note-list li { border-left: 3px solid #000; padding-left: 6px; margin-bottom: 2px; white-space: pre-wrap; }
        body.hide-ann-marks .ann-marks { display: none; }
        body:not(.show-ann-notes) .ann-pin, body:not(.show-ann-notes) .ann-note-list { display: none; }
        .toolbar label.ann-toggle { margin: 0 8px; font-size: 12px; font-weight: bold; color: #1f3a5f; cursor: pointer; }
  `;
}

/** The two checkboxes for the binder's toolbar; empty when no exhibit page has annotations. */
window.binderAnnotationControls = function binderAnnotationControls(data) {
  const any = CaseDocs.exhibits(data).some(ex => (ex.pages || []).some(p => PageAnnotations.summary(p).total));
  if (!any) return "";
  return `
        <label class="ann-toggle"><input type="checkbox" id="annMarks" checked> Include highlights and drawings</label>
        <label class="ann-toggle"><input type="checkbox" id="annNotes"> Include text notes</label>`;
}

/** Script (no <script> tags) that wires those checkboxes inside the binder document. */
window.binderAnnotationScript = function binderAnnotationScript() {
  return `
        const annMarks = document.getElementById('annMarks');
        const annNotes = document.getElementById('annNotes');
        if (annMarks) annMarks.addEventListener('change', () => document.body.classList.toggle('hide-ann-marks', !annMarks.checked));
        if (annNotes) annNotes.addEventListener('change', () => document.body.classList.toggle('show-ann-notes', annNotes.checked));
  `;
}
