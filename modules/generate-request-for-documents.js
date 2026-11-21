// Function Module: generateRequestForDocuments
window.generateRequestForDocuments = async function generateRequestForDocuments() {
  const ctx = getDocumentContext();
  if (!(await preflightDocument(ctx, "requests for production", { needsCaseNumber: true }))) return;

  const docTitle = `${ctx.activeRole.toUpperCase()}'S FIRST REQUEST FOR PRODUCTION OF DOCUMENTS TO ${ctx.opposingRole.toUpperCase()}`;
  const documentRequests = discoveryItemsForDocument("documentRequests", ctx);

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, "REQUEST FOR PRODUCTION OF DOCUMENTS")}
      ${docTitleBlock(docTitle)}

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} pursuant to ${esc(Jurisdictions.citeOr(ctx.jurisdiction, "rfp"))}, and requests that ${ctx.opposingRole} <strong>${esc(ctx.opposingParty.toUpperCase())}</strong> produce and permit inspection and copying of the documents and items set forth below within ${DocInstructions.daysPhrase(ctx)} of service hereof.
      </p>

      ${DocDefinitions.build(ctx, "rfp")}
      ${DocInstructions.build(ctx, "rfp")}

      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase; page-break-after: avoid;">
        REQUESTS FOR PRODUCTION
      </div>
  `;

  documentRequests.forEach((item, idx) => {
    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>REQUEST NO. ${idx + 1}:</strong> ${esc(item.text)}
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

  createDraft("rfp", docDisplayTitle(docTitle), html);
}
