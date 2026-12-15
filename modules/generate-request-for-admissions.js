// Function Module: generateRequestForAdmissions
window.generateRequestForAdmissions = async function generateRequestForAdmissions() {
  const ctx = getDocumentContext();
  const { isDefense } = ctx;
  if (!(await preflightDocument(ctx, "requests for admission", { needsCaseNumber: true }))) return;

  const docTitle = `${ctx.activeRole.toUpperCase()}'S FIRST SET OF REQUESTS FOR ADMISSION TO ${ctx.opposingRole.toUpperCase()}`;

  // Build admission requests from the chronology (escaped; citations shown as (Exhibit …)).
  // Only our side's events go in; the other side's are requests we have to answer.
  const admissionRequests = [];
  PartySide.filterBySide(caseData.timeline, "ours", caseData.partyRole).filter(t => !FactKind.isTestimony(t)).forEach(t => {
    const eventStr = typeof t === 'object' ? (t.event || t.description || "") : t;
    // An event already worded as a request (one ingested from a served document) is not prefixed again
    if (eventStr) admissionRequests.push(docFactText(/^\s*(?:please\s+)?admit\b/i.test(eventStr) ? eventStr : `Admit that ${t.date ? `on or about ${t.date}, ` : ""}${eventStr}`));
  });
  if (admissionRequests.length === 0) {
    (caseData.facts || []).forEach(f => admissionRequests.push(docFactText(`Admit that ${f}`)));
  }

  // Standard civil requests when the chronology is empty (generic, no case facts invented)
  if (admissionRequests.length === 0) {
    if (isDefense) {
      admissionRequests.push(`Admit that Plaintiff was subject to the jurisdiction and venue of this Court at the time this action was filed.`);
      admissionRequests.push(`Admit that Plaintiff received written notice or correspondence from Defendant regarding the subject matter of this dispute prior to filing suit.`);
      admissionRequests.push(`Admit that Defendant fulfilled all material legal and contractual obligations owed to Plaintiff regarding the matters alleged in the Complaint.`);
      admissionRequests.push(`Admit that the documents produced by Defendant in this action are authentic copies of business records maintained in the ordinary course of business.`);
    } else {
      admissionRequests.push(`Admit that Defendant was subject to the jurisdiction and venue of this Court at all times relevant to this action.`);
      admissionRequests.push(`Admit that Defendant received written notice from Plaintiff prior to the commencement of this litigation.`);
      admissionRequests.push(`Admit that Defendant engaged in the acts or omissions alleged in Plaintiff's Complaint within this county and state.`);
      admissionRequests.push(`Admit that the documents attached to Plaintiff's pleadings or exhibits are true and authentic copies of the originals.`);
    }
  }

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, "REQUESTS FOR ADMISSION")}
      ${docTitleBlock(docTitle)}

      <!-- Statutory Preamble & Warning -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} pursuant to ${esc(Jurisdictions.citeOr(ctx.jurisdiction, "rfa"))}, and propounds this First Set of Requests for Admission to ${ctx.opposingRole} <strong>${esc(ctx.opposingParty.toUpperCase())}</strong>.
      </p>

      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        You are required to answer each request separately and fully in writing under oath within ${DocInstructions.daysPhrase(ctx)} after service hereof. Pursuant to ${esc(Jurisdictions.citeOr(ctx.jurisdiction, "rfaDeemed"))}, each matter of which an admission is requested shall be deemed admitted unless, within ${DocInstructions.daysPhrase(ctx)} after service, the party to whom the request is directed serves a written answer or objection addressed to the matter.
      </p>

      ${DocDefinitions.build(ctx, "rfa")}
      ${DocInstructions.build(ctx, "rfa")}

      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase; page-break-after: avoid;">
        REQUESTS FOR ADMISSION
      </div>
  `;

  admissionRequests.forEach((reqText, idx) => {
    let cleanReq = String(reqText).replace(/^Admit that Admit that/i, 'Admit that');
    if (!cleanReq.endsWith('.')) cleanReq += '.';

    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>REQUEST NO. ${idx + 1}:</strong> ${cleanReq}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 12pt; color: #555;">
        <strong>RESPONSE:</strong> ____________________________________________________________________
      </div>
    `;
  });

  html += `
      ${docSignatureBlock(ctx)}
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  createDraft("rfa", docDisplayTitle(docTitle), html);
}
