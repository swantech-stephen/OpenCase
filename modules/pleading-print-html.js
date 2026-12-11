// Function Module: pleadingPrintHtml — the printable HTML for a drafted document, shared by Print / Save PDF and Prepare for filing
window.pleadingPrintHtml = function pleadingPrintHtml(paperContainer, title = "Legal Pleading") {
  // Numbered 28-line pleading paper, when the document is marked for it (see pleading-paper-layout.js)
  const numbered = Boolean(paperContainer.querySelector(`[${PleadingPaperLayout.ATTRIBUTE}]`));
  const safeTitle = String(title).replace(/[<&>]/g, c => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;" }[c]));
  return `<!DOCTYPE html>
    <html>
      <head>
        <title>${safeTitle}</title>
        <style>
          @page {
            size: letter portrait;
            margin: 1in;
          }
          body {
            font-family: 'Times New Roman', Times, serif;
            font-size: 12pt;
            color: #000;
            margin: 0;
            padding: 0;
            background: #fff;
          }
          p {
            margin: 6pt 0;
          }
          ${numbered ? PleadingPaperLayout.css() : ""}
        </style>
      </head>
      <body>
        ${numbered ? PleadingPaperLayout.gutterHtml() : ""}
        ${paperContainer.innerHTML}
      </body>
    </html>`;
}
