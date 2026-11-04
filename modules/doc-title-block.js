// Function Module: docTitleBlock
window.docTitleBlock = function docTitleBlock(title) {
  return `
      <div style="text-align: center; margin: 18pt 0; font-weight: bold; text-transform: uppercase; text-decoration: underline;">
        ${esc(title)}
      </div>`;
}
