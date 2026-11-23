// Function Module: exportPleadingToPDF
window.exportPleadingToPDF = function exportPleadingToPDF(paperContainer) {
  const printFrame = document.createElement('iframe');
  printFrame.style.position = 'fixed';
  printFrame.style.right = '0';
  printFrame.style.bottom = '0';
  printFrame.style.width = '0';
  printFrame.style.height = '0';
  printFrame.style.border = '0';
  document.body.appendChild(printFrame);

  // Numbered 28-line pleading paper, when the document is marked for it (see pleading-paper-layout.js)
  const numbered = Boolean(paperContainer.querySelector(`[${PleadingPaperLayout.ATTRIBUTE}]`));

  const frameDoc = printFrame.contentWindow.document;
  frameDoc.open();
  frameDoc.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Legal Pleading</title>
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
    </html>
  `);
  frameDoc.close();

  setTimeout(() => {
    printFrame.contentWindow.focus();
    printFrame.contentWindow.print();
    setTimeout(() => {
      document.body.removeChild(printFrame);
    }, 1000);
  }, 250);
}
