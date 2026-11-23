// Optional 28-line numbered pleading paper for the print / PDF export. Some courts require it (California
// and a few others); Georgia does not, so it is off unless the case's jurisdiction or the user turns it on.
// Pure logic with no DOM code, so the browser (window.PleadingPaperLayout) and the tests (require) share it.
//
//   PleadingPaperLayout.requiredBy(ctx)   ->  true when the jurisdiction requires pleading paper
//   PleadingPaperLayout.isOn(html)        ->  true when a document's HTML carries the marker attribute
//   PleadingPaperLayout.css()             ->  print CSS for the export frame
//   PleadingPaperLayout.gutterHtml()      ->  the 1-28 line numbers, repeated on every printed page
//
// A document opts in with data-pleading-paper="28" on its outer element. The layout sets every line to 24pt, so 28
// lines fill the 9.33in between the 0.75in top and bottom margins.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PleadingPaperLayout = api;
})(typeof self !== "undefined" ? self : this, function () {
  const LINES = 28;
  const LINE_HEIGHT_PT = 24;
  const ATTRIBUTE = "data-pleading-paper";

  /**
   * Whether the jurisdiction requires numbered pleading paper. A case turns it on with caseInfo.pleadingPaper = true,
   * and the pluggable jurisdiction can declare `pleadingPaper: true` in the same way. Otherwise it is off.
   */
  function requiredBy(ctx) {
    return ctx?.info?.pleadingPaper === true || ctx?.jurisdiction?.pleadingPaper === true;
  }

  function isOn(html) {
    return new RegExp(`${ATTRIBUTE}\\s*=\\s*["']?\\d`).test(String(html || ""));
  }

  function gutterHtml() {
    const numbers = Array.from({ length: LINES }, (_, i) => `<div>${i + 1}</div>`).join("");
    return `<div class="pp-gutter" aria-hidden="true">${numbers}</div>`;
  }

  function css() {
    return `
      @page { size: letter portrait; margin: 0.75in 0.75in 0.75in 1.25in; }
      [${ATTRIBUTE}], [${ATTRIBUTE}] * { line-height: ${LINE_HEIGHT_PT}pt !important; }
      [${ATTRIBUTE}] { padding: 0 !important; border-left: 3px double #000; padding-left: 12pt !important; border-right: 1px solid #000; padding-right: 8pt !important; }
      .pp-gutter { position: fixed; top: 0; left: -0.65in; width: 0.45in; text-align: right; font-size: 11pt; }
      .pp-gutter div { height: ${LINE_HEIGHT_PT}pt; line-height: ${LINE_HEIGHT_PT}pt; }`;
  }

  return { requiredBy, isOn, css, gutterHtml, LINES, LINE_HEIGHT_PT, ATTRIBUTE };
});
