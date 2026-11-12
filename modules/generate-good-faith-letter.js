/**
 * Function Module: generateGoodFaithLetter
 * Generates a Universal USCR 6.4 / Discovery Conferral Letter for any Georgia Civil Action.
 * Minimizes personal name usage, using role-based references ("Defendant") throughout.
 */
window.generateGoodFaithLetter = async function generateGoodFaithLetter() {
  const ctx = getDocumentContext();
  const info = ctx.info;
  // 1. Preflight validation
  if (!(await preflightDocument(ctx, "good faith letter", { needsCaseNumber: true }))) return;

  const docTitle = `NOTICE OF UNTIMELY DISCOVERY RESPONSES AND UNIFORM SUPERIOR COURT RULE 6.4 GOOD FAITH CONFERRAL`;
  
  // 2. Resolve Dynamic Context Variables
  const serviceDate = ctx.discoveryServedDate || "October 9, 2026";
  const deadlineDate = ctx.discoveryDeadlineDate || "November 9, 2026";
  const cureDeadlineDate = ctx.cureDeadlineDate || "November 18, 2026";

  // Pull opposing counsel details from whichever context schema is populated
  const counselName = ctx.opposingCounsel?.name || ctx.opposingCounselName || ctx.serveOnName || "Counsel of Record";
  
  // Role-based conferral points (no personal names used)
  const conferralPoints = ctx.conferralPoints || [
    `On ${serviceDate}, ${ctx.activeRole} served ${ctx.opposingRole} via ${esc(ctx.serviceMethod || "PeachCourt eService")} with ${ctx.activeRole}'s First Requests for Admission, Interrogatories, and Requests for Production of Documents.`,
    `Pursuant to O.C.G.A. § 9-11-36(a) and USCR 36.16(D), ${ctx.opposingRole}'s statutory 30-day response deadline expired on ${deadlineDate}.`,
    `To date, no written answers, objections, or requests for an extension of time have been received.`,
    `Pursuant to O.C.G.A. § 9-11-36(a), all Requests for Admission served on ${serviceDate} are now conclusively deemed admitted as a matter of law.`,
    `In a good faith effort to resolve this discovery matter prior to court intervention, ${ctx.activeRole} requests that opposing counsel confirm in writing within five (5) business days that ${ctx.opposingRole} acknowledges these deemed admissions under O.C.G.A. § 9-11-36(a).`,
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
        COMES NOW ${docAppearance(ctx)} and submits this formal Notice of Untimely Discovery Responses and Good Faith Conferral pursuant to Uniform Superior Court Rule 6.4(B), respectfully showing the Court and opposing counsel as follows:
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