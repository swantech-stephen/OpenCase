// Function Module: generateDiscoveryResponses
/**
 * Creates our formal response to what the other side served on us. kind is "interrogatories",
 * "documentRequests" or "admissions". Counts have no document of their own: the answer pleading responds to them.
 * Use draftDiscoveryResponses(kind) from the UI, which checks for missing responses first.
 */
window.generateDiscoveryResponses = async function generateDiscoveryResponses(kind) {
  if (!DiscoveryResponse.isKind(kind)) return;
  const k = DiscoveryResponse.KINDS[kind];
  const ctx = getDocumentContext();
  if (!(await preflightDocument(ctx, k.documentName, { needsCaseNumber: true }))) return;

  const list = DiscoveryResponse.entries(caseData, kind);
  if (list.length === 0) {
    notify(`The other side has not served any ${k.plural} on this case.`, "info");
    return;
  }

  const docTitle = DiscoveryResponse.documentTitle(ctx, kind);
  const header = docCourtHeader(ctx);

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; background: #fff; padding: 20px;">
      ${header}
      ${docCaption(ctx, DiscoveryResponse.captionTitle(kind))}
      ${docTitleBlock(docTitle)}
      ${DiscoveryResponse.preamble(ctx, kind, list, { appearance: docAppearance(ctx) })}
      ${DiscoveryResponse.sectionHeading(kind)}
      ${DiscoveryResponse.itemsHtml(kind, list)}
      ${docSignatureBlock(ctx)}
  `;

  // Answers to interrogatories are sworn to by the party, even when a lawyer signs the objections
  if (kind === "interrogatories") {
    html += DiscoveryResponse.verification(ctx, { header, caption: docCaption(ctx) });
  }

  html += `
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  createDraft(k.draftType, docDisplayTitle(docTitle), html);
}
