/**
 * Function Module: generateGoodFaithLetter
 * Generates a Discovery Conferral Letter. Georgia cases cite USCR 6.4; other jurisdictions get the same letter
 * with the rule citations taken from the jurisdiction registry (or neutral wording where none is on record).
 * Minimizes personal name usage, using role-based references ("Defendant") throughout.
 */
window.generateGoodFaithLetter = async function generateGoodFaithLetter() {
  const ctx = getDocumentContext();
  const info = ctx.info;
  // 1. Preflight validation
  if (!(await preflightDocument(ctx, "good faith letter", { needsCaseNumber: true }))) return;

  const jur = ctx.jurisdiction;
  const conferral = jur.conferral || {};
  const rfaRule = Jurisdictions.citeOr(jur, "rfa");
  const deadlineCite = conferral.deadlineCite || rfaRule;
  const deemedCite = conferral.deemedCite || Jurisdictions.citeOr(jur, "rfaDeemed");
  const docTitle = conferral.title || `NOTICE OF UNTIMELY DISCOVERY RESPONSES AND GOOD FAITH CONFERRAL`;
  const responseDays = DocInstructions.responseDays(ctx);
  
  // 2. Resolve Dynamic Context Variables
  const serviceDate = ctx.discoveryServedDate || "October 9, 2026";
  const deadlineDate = ctx.discoveryDeadlineDate || "November 9, 2026";
  const cureDeadlineDate = ctx.cureDeadlineDate || "November 18, 2026";

  // Pull opposing counsel details from whichever context schema is populated
  const counselName = ctx.opposingCounsel?.name || ctx.opposingCounselName || ctx.serveOnName || "Counsel of Record";
  
  // Role-based conferral points (no personal names used)
  const conferralPoints = ctx.conferralPoints || [
    `On ${serviceDate}, ${ctx.activeRole} served ${ctx.opposingRole} via ${esc(ctx.serviceMethod || conferral.eService || "electronic service or mail")} with ${ctx.activeRole}'s First Requests for Admission, Interrogatories, and Requests for Production of Documents.`,
    `Pursuant to ${deadlineCite}, ${ctx.opposingRole}'s statutory ${responseDays}-day response deadline expired on ${deadlineDate}.`,
    `To date, no written answers, objections, or requests for an extension of time have been received.`,
    `Pursuant to ${deemedCite}, all Requests for Admission served on ${serviceDate} are now conclusively deemed admitted as a matter of law.`,
    `In a good faith effort to resolve this discovery matter prior to court intervention, ${ctx.activeRole} requests that opposing counsel confirm in writing within five (5) business days that ${ctx.opposingRole} acknowledges these deemed admissions under ${deemedCite}.`,
    `If no response or cure is provided by ${cureDeadlineDate}, ${ctx.activeRole} will proceed with filing a Motion for Partial Summary Judgment on Liability based upon the established deemed admissions.`
  ];

  // 3. Assemble HTML Document String
  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx)}
      ${docTitleBlock(docTitle)}

      <!-- Recipient Block (Role-Based, dynamically populated from ctx) -->
      <div style="margin-bottom: 18pt; line-height: 1.5;">
        <strong>TO:</strong> ${esc(counselName)}<br />
        Attorney for ${esc(ctx.opposingRole)}<br />
      </div>

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} and submits this formal Notice of Untimely Discovery Responses and Good Faith Conferral ${conferral.ruleCite ? `pursuant to ${conferral.ruleCite}, ` : ""}respectfully showing the Court and opposing counsel as follows:
      </p>

      <!-- Clean Numbered Conferral Points -->
      ${conferralPoints.map((pt, idx) => `
        <p style="text-indent: 36pt; margin: 12pt 0;">
          <strong>${idx + 1}.</strong> ${pt}
        </p>
      `).join('')}

      <br />
      ${docSignatureBlock(ctx)}
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  // 4. Save/Render Draft
  createDraft("good_faith_letter", docDisplayTitle(docTitle), html);
};