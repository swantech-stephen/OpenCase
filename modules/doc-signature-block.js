// Function Module: docSignatureBlock
window.docSignatureBlock = function docSignatureBlock(ctx) {
  const info = ctx.info;
  const lines = [
    ...docSignerLines(ctx),
    ...docAddressLines(info.filerAddress, ["[Street Address]", "[City, State ZIP]"]),
    `Telephone: ${info.filerPhone ? esc(info.filerPhone) : "[Phone]"}`,
    `Email: ${info.filerEmail ? esc(info.filerEmail) : "[Email]"}`
  ];
  return `
      <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
        Dated: ${new Date().toLocaleDateString()}<br><br>
        Respectfully submitted,<br><br><br>
        ____________________________________<br>
        ${lines.join("<br>\n        ")}
      </div>
      <div style="clear: both;"></div>`;
}
