// Function Module: buildPageViewerDialog
/**
 * Builds the (closed) page viewer <dialog> and returns it with the elements the viewer drives.
 * A native modal <dialog> gives the backdrop, Esc to cancel and an inert page behind it.
 */
window.buildPageViewerDialog = function buildPageViewerDialog() {
  const dialog = document.createElement("dialog");
  dialog.className = "page-viewer";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "pageViewerTitle");

  const button = (action, iconName, label, shortcut = "") =>
    `<button type="button" class="btn-action btn-icon" data-pv="${action}" title="${label}${shortcut ? ` (${shortcut})` : ""}" aria-label="${label}">${icon(iconName)}</button>`;

  dialog.innerHTML = `
    <div class="pv-bar">
      <div class="pv-title">
        <h2 id="pageViewerTitle" class="pv-label" aria-live="polite"></h2>
        <span class="pv-source"></span>
      </div>
      <div class="pv-controls" role="toolbar" aria-label="Page viewer controls">
        ${button("prev", "prev", "Previous page", "Left arrow")}
        ${button("next", "next", "Next page", "Right arrow")}
        <span class="pv-sep" aria-hidden="true"></span>
        ${button("zoom-out", "zoom-out", "Zoom out", "-")}
        <span class="pv-readout" data-pv="readout" role="status" aria-label="Zoom level"></span>
        ${button("zoom-in", "zoom-in", "Zoom in", "+")}
        ${button("fit", "fit", "Fit page to window", "0")}
        ${button("rotate", "rotate-cw", "Rotate 90 degrees", "R")}
        ${button("annotate", "annotate", "Annotate this page")}
        ${button("forensics", "search", "Check photo: metadata, edits and reverse search")}
        ${button("translate", "translate", "Translate (unofficial)")}
        ${button("read-aloud", "speaker", "Read this page aloud")}
        ${button("cleanup", "cleanup", "Clean up this scan: turn, straighten, crop, contrast")}
        ${button("sweep", "sweep", "Sweep this document: every page read by subagents")}
        <span class="pv-sep" aria-hidden="true"></span>
        <a class="btn-action btn-icon" data-pv="download" download hidden>${icon("download")}</a>
        ${button("close", "close", "Close", "Esc")}
      </div>
    </div>
    <div class="pv-tools" data-pv="tools" hidden>${pageAnnotationToolbarHtml()}</div>
    <div class="pv-stage" tabindex="0" role="group" aria-label="Page preview. Left and right arrows change page. Plus and minus zoom. Shift with the arrow keys moves a zoomed page."></div>
  `;

  const part = (name) => dialog.querySelector(`[data-pv="${name}"]`);
  return {
    dialog,
    label: dialog.querySelector(".pv-label"),
    source: dialog.querySelector(".pv-source"),
    stage: dialog.querySelector(".pv-stage"),
    readout: part("readout"),
    download: part("download"),
    buttons: {
      prev: part("prev"), next: part("next"), zoomOut: part("zoom-out"), zoomIn: part("zoom-in"),
      fit: part("fit"), rotate: part("rotate"), annotate: part("annotate"),
      forensics: part("forensics"), translate: part("translate"), readAloud: part("read-aloud"), cleanup: part("cleanup"), sweep: part("sweep"), close: part("close")
    },
    tools: part("tools")
  };
}
