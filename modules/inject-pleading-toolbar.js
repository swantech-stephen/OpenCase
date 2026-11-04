// Function Module: injectPleadingToolbar
window.injectPleadingToolbar = function injectPleadingToolbar(paperContainer) {
  let toolbar = document.getElementById("pleadingToolbar");
  if (!toolbar) {
    toolbar = document.createElement("div");
    toolbar.id = "pleadingToolbar";
    toolbar.style.cssText = `
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 10px;
      background: var(--editor-toolbar-bg);
      border: 1px solid var(--editor-toolbar-border);
      border-radius: 6px 6px 0 0;
      margin-bottom: -1px;
      font-family: Arial, sans-serif;
      font-size: 13px;
      position: sticky;
      top: 0px;
      z-index: 100;
      box-shadow: var(--shadow);
    `;

    const buttons = [
      { label: '<b>B</b>', cmd: 'bold', title: 'Bold' },
      { label: '<i>I</i>', cmd: 'italic', title: 'Italic' },
      { label: '<u>U</u>', cmd: 'underline', title: 'Underline' },
      { type: 'separator' },
      { label: 'Left', cmd: 'justifyLeft', title: 'Align Left' },
      { label: 'Center', cmd: 'justifyCenter', title: 'Align Center' },
      { label: 'Right', cmd: 'justifyRight', title: 'Align Right' },
      { label: 'Justify', cmd: 'justifyFull', title: 'Justify Text' },
      { type: 'separator' },
      { label: '• List', cmd: 'insertUnorderedList', title: 'Bullet List' },
      { label: '1. List', cmd: 'insertOrderedList', title: 'Numbered List' },
      { label: 'Indent', cmd: 'indent', title: 'Increase Indent' },
      { label: 'Outdent', cmd: 'outdent', title: 'Decrease Indent' },
      { type: 'separator' },
      { label: 'Indent ¶', custom: 'toggleIndent', title: 'Toggle Legal Paragraph Indent (36pt)' },
      { label: 'Line Space', custom: 'toggleLineSpacing', title: 'Toggle 1.5x / 2.0x Spacing' },
      { type: 'separator' },
      { label: 'Save PDF', custom: 'savePDF', title: 'Export / Save Document as PDF' }
    ];

    buttons.forEach(btn => {
      if (btn.type === 'separator') {
        const sep = document.createElement("span");
        sep.style.cssText = "border-left: 1px solid var(--editor-btn-border); margin: 0 4px;";
        toolbar.appendChild(sep);
        return;
      }

      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = btn.label;
      button.title = btn.title;
      button.style.cssText = `
        background: ${btn.custom === 'savePDF' ? 'var(--editor-save-bg)' : 'var(--editor-btn-bg)'};
        color: ${btn.custom === 'savePDF' ? 'var(--on-solid)' : 'var(--editor-btn-text)'};
        border: 1px solid ${btn.custom === 'savePDF' ? 'var(--editor-save-bg)' : 'var(--editor-btn-border)'};
        font-weight: ${btn.custom === 'savePDF' ? 'bold' : 'normal'};
        border-radius: 4px;
        padding: 4px 8px;
        cursor: pointer;
        font-size: 12px;
        line-height: 1.2;
      `;

      button.addEventListener("mousedown", (e) => e.preventDefault());

      button.addEventListener("click", () => {
        if (btn.cmd) {
          document.execCommand(btn.cmd, false, null);
        } else if (btn.custom === 'toggleIndent') {
          const selection = window.getSelection();
          if (selection.rangeCount > 0) {
            let node = selection.anchorNode;
            while (node && node !== paperContainer && node.nodeName !== 'P' && node.nodeName !== 'DIV') {
              node = node.parentNode;
            }
            if (node && node !== paperContainer) {
              node.style.textIndent = node.style.textIndent === '36pt' ? '0pt' : '36pt';
            }
          }
        } else if (btn.custom === 'toggleLineSpacing') {
          const innerDoc = paperContainer.firstElementChild;
          if (innerDoc) {
            innerDoc.style.lineHeight = innerDoc.style.lineHeight === '1.5' ? '2.0' : '1.5';
          }
        } else if (btn.custom === 'savePDF') {
          exportPleadingToPDF(paperContainer);
        }
      });

      toolbar.appendChild(button);
    });

    paperContainer.parentNode.insertBefore(toolbar, paperContainer);
  }
}
