// Function Module: docCaption
window.docCaption = function docCaption(ctx, captionTitle = "") {
  return `
      <div style="display: flex; justify-content: space-between; margin-top: 24pt; margin-bottom: 24pt; border-bottom: 1px solid #000; padding-bottom: 12pt;">
        <div style="width: 50%; border-right: 1px solid #000; padding-right: 10px;">
          <strong>${esc(ctx.plaintiff.toUpperCase())}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Plaintiff,<br><br>
          v.<br><br>
          <strong>${esc(ctx.defendant.toUpperCase())}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Defendant.
        </div>
        <div style="width: 45%; padding-left: 15px;">
          <strong>${esc(Jurisdictions.fileNoLabel(ctx.jurisdiction))}</strong><br>
          ${ctx.caseNo ? esc(ctx.caseNo) : "____________________"}
          ${captionTitle ? `<br><br><strong>${esc(captionTitle)}</strong>` : ""}
        </div>
      </div>`;
}
