// Function Module: docCourtHeader
window.docCourtHeader = function docCourtHeader(ctx) {
  const lines = Jurisdictions.headerLines(ctx.jurisdiction, { courtType: ctx.info.courtType, county: ctx.county, district: ctx.district });
  return `
      <div style="text-align: center; font-weight: bold; text-transform: uppercase;">
        ${lines.map(esc).join("<br>\n        ")}
      </div>`;
}
