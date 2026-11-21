// Function Module: generateInterrogatories
window.generateInterrogatories = async function generateInterrogatories() {
  const ctx = getDocumentContext();
  if (!(await preflightDocument(ctx, "interrogatories", { needsCaseNumber: true }))) return;

  const docTitle = `${ctx.activeRole.toUpperCase()}'S FIRST SET OF INTERROGATORIES TO ${ctx.opposingRole.toUpperCase()}`;
  const interrogatories = discoveryItemsForDocument("interrogatories", ctx);

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, "INTERROGATORIES")}
      ${docTitleBlock(docTitle)}

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} pursuant to ${esc(Jurisdictions.citeOr(ctx.jurisdiction, "interrogatories"))}, and propounds the following First Set of Interrogatories to ${ctx.opposingRole} <strong>${esc(ctx.opposingParty.toUpperCase())}</strong>, to be answered separately, fully, and under oath within ${DocInstructions.daysPhrase(ctx)} of service hereof.
      </p>

      ${DocDefinitions.build(ctx, "interrogatories")}
      ${DocInstructions.build(ctx, "interrogatories")}

      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase; page-break-after: avoid;">
        INTERROGATORIES
      </div>
  `;

  interrogatories.forEach((item, idx) => {
    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>INTERROGATORY NO. ${idx + 1}:</strong> ${esc(item.text)}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 18pt; color: #555; line-height: 1.5;">
        ${docDiscoveryResponse(item.response)}
      </div>
    `;
  });

  html += `
      ${docSignatureBlock(ctx)}
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  createDraft("interrogatories", docDisplayTitle(docTitle), html);
}
