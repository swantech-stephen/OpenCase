// Function Module: docCourtHeader
window.docCourtHeader = function docCourtHeader(ctx) {
  const court = ctx.court.includes("COURT") ? ctx.court : `${ctx.court} COURT`;
  return `
      <div style="text-align: center; font-weight: bold; text-transform: uppercase;">
        IN THE ${esc(court)} OF ${esc(ctx.county)} COUNTY<br>
        STATE OF GEORGIA
      </div>`;
}
