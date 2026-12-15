// Function Module: generateLegalPleading
window.generateLegalPleading = async function generateLegalPleading() {
  const ctx = getDocumentContext();
  const { isDefense } = ctx;
  const docName = isDefense ? "answer" : "complaint";
  if (!(await preflightDocument(ctx, docName, { needsClaim: !isDefense, needsRelief: !isDefense }))) return;

  // The complaint states the plaintiff's counts and the answer responds to those same counts, so a counterclaim is in neither
  const counts = PartySide.complaintCounts(caseData.counts);
  const jur = ctx.jurisdiction;
  const lawName = jur.lawName;
  // Some courts (Georgia Magistrate Court) have no jury trials, so the complaint there carries no jury demand
  const isJuryDemand = !isDefense && Jurisdictions.allowsJury(jur, ctx.info.courtType);
  const docTitle = isDefense
    ? "DEFENDANT'S ANSWER AND AFFIRMATIVE DEFENSES"
    : (isJuryDemand ? "COMPLAINT AND DEMAND FOR JURY TRIAL" : "COMPLAINT");

  let paragraphCount = 1;
  let sectionCount = 0;
  const section = (title) => `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
        ${getRoman(++sectionCount)}. ${title}
      </div>`;
  const para = (text) => `
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> ${text}</p>`;

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, docTitle)}
      ${docTitleBlock(docTitle)}

      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} and files this ${isDefense ? 'Answer and Affirmative Defenses' : 'Complaint'} against ${ctx.opposingRole}, respectfully showing the Court as follows:
      </p>
  `;

  // DEFENSE-SPECIFIC: AFFIRMATIVE DEFENSES SECTION
  if (isDefense) {
    html += `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
        AFFIRMATIVE DEFENSES
      </div>
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>FIRST DEFENSE (Failure to State a Claim):</strong> Plaintiff's Complaint fails to state a claim upon which relief can be granted under ${esc(lawName)}.</p>
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>SECOND DEFENSE (Lack of Causation / Fault of Others):</strong> Any loss, injury, or damage alleged by Plaintiff was not caused by Defendant, but was instead proximately caused by Plaintiff's own conduct, negligence, or third parties beyond Defendant's control.</p>
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>THIRD DEFENSE (Failure to Mitigate):</strong> Plaintiff failed to exercise ordinary care to avoid or mitigate the alleged damages claimed in this action.</p>
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>FOURTH DEFENSE (Statutory Bar / Accord and Satisfaction):</strong> Defendant reserves all statutory defenses under ${esc(Jurisdictions.pleadingCite(jur, "affirmativeDefenses") || jur.rules.name)}, pending full completion of discovery.</p>
    `;
  }

  // JURISDICTION AND VENUE
  const jurisdiction = Array.isArray(caseData.jurisdiction)
    ? caseData.jurisdiction
    : (typeof caseData.jurisdiction === 'string' && caseData.jurisdiction.trim() ? [caseData.jurisdiction.trim()] : []);

  html += section("JURISDICTION AND VENUE");
  if (jurisdiction.length > 0) {
    jurisdiction.forEach(jText => { html += para(esc(jText)); });
  } else if (isDefense) {
    html += para("Defendant admits jurisdiction solely for the purposes of this action, while denying all liability and allegations of wrongdoing.");
    html += para(`Venue is proper in this Court pursuant to ${esc(lawName)}.`);
  } else {
    html += para(jur.kind === "federal" ? "Plaintiff submits to the jurisdiction of this Court." : `Plaintiff is a resident of the State of ${esc(jur.name)} and submits to the jurisdiction of this Court.`);
    html += para(`Defendant is subject to the personal jurisdiction and venue of this Court as Defendant resides in, transacts business in, or committed the unlawful acts within ${esc(ctx.countyName)}${esc(jur.locationSuffix)}${jur.kind === "federal" ? "" : `, ${esc(jur.name)}`}.`);
    html += para("This Court has subject matter jurisdiction over the claims and amount in controversy asserted herein.");
  }

  // STATEMENT OF FACTS (from the chronology)
  html += section("STATEMENT OF FACTS");
  const ourEvents = PartySide.filterBySide(caseData.timeline, "ours", caseData.partyRole).filter(t => !FactKind.isTestimony(t));
  const facts = ourEvents.length > 0
    ? ourEvents.map(t => {
        const event = typeof t === 'object' ? (t.event || t.description || "") : t;
        return `${t.date ? `On or about ${t.date}, ` : ""}${event}`;
      })
    : (caseData.facts || []);

  if (facts.length > 0) {
    facts.forEach(fact => { html += para(docFactText(fact)); });
  } else {
    html += para(isDefense
      ? "Defendant denies all factual allegations contained in Plaintiff's Complaint except as explicitly admitted herein."
      : "Plaintiff incorporates by reference all relevant facts associated with this claim.");
  }

  // COUNTS: the complaint states them; the answer responds to each one
  if (counts.length > 0) {
    html += section(isDefense ? "RESPONSE TO THE COUNTS OF THE COMPLAINT" : "CAUSES OF ACTION / CLAIMS");

    counts.forEach((count, idx) => {
      html += `
      <div style="font-weight: bold; text-align: center; margin-top: 16pt; margin-bottom: 8pt; text-transform: uppercase;">
        ${esc(countHeading(count, idx))}
      </div>`;
      if (isDefense) {
        html += para(`Defendant incorporates by reference all preceding paragraphs as if fully set forth herein.`);
        const answerLines = countParagraphs(count.answer);
        if (answerLines.length > 0) {
          answerLines.forEach(line => { html += para(docFactText(line)); });
        } else {
          html += para(`[Defendant's response to Count ${getRoman(idx + 1)} has not been entered.]`);
        }
      } else {
        html += para(`${ctx.activeRole} re-alleges and incorporates by reference all preceding paragraphs as if fully set forth herein.`);
        countParagraphs(count.description).forEach(line => { html += para(docFactText(line)); });
      }
    });
  }

  // DEMAND FOR JURY TRIAL
  if (isJuryDemand) {
    html += section("DEMAND FOR JURY TRIAL");
    html += `
      <p style="text-indent: 36pt; margin: 6pt 0;">
        ${ctx.activeRole} hereby demands a trial by jury on all issues and causes of action so triable as a matter of right pursuant to ${esc(lawName)}.
      </p>`;
  }

  // PRAYER FOR RELIEF
  html += section("PRAYER FOR RELIEF");
  html += `
      <p style="text-indent: 36pt; margin: 6pt 0;">
        WHEREFORE, ${ctx.activeRole} respectfully prays that this Court grant judgment in favor of ${ctx.activeRole} and against ${ctx.opposingRole}, and award the following relief:
      </p>`;

  let prayerItems = Array.isArray(caseData.relief)
    ? caseData.relief
    : (typeof caseData.relief === 'string' && caseData.relief.trim() ? [caseData.relief] : []);
  if (prayerItems.length === 0 && isDefense) {
    // Standard relief for an answer when none was entered
    prayerItems = [
      "That Plaintiff's Complaint be dismissed with prejudice;",
      "That judgment be entered in favor of Defendant on all counts;",
      `Award of reasonable attorney fees and expenses of litigation${Jurisdictions.pleadingCite(jur, "lawsuitFees") ? ` pursuant to ${Jurisdictions.pleadingCite(jur, "lawsuitFees")}` : " as allowed by law"};`,
      "Such other and further relief as this Court deems just and proper."
    ];
  }

  const cleanedList = [];
  prayerItems.forEach(item => {
    let cleanItem = String(item).trim();
    if (cleanItem.toUpperCase().startsWith("WHEREFORE")) {
      const commaIdx = cleanItem.indexOf(",");
      if (commaIdx !== -1) cleanItem = cleanItem.substring(commaIdx + 1).trim();
    }

    cleanItem.split(";").forEach(sub => {
      let trimmed = sub.trim();
      if (trimmed.startsWith("(") && trimmed.indexOf(")") !== -1) {
        trimmed = trimmed.substring(trimmed.indexOf(")") + 1).trim();
      }
      if (trimmed.toLowerCase().startsWith("and ")) {
        trimmed = trimmed.substring(4).trim();
      }
      while (trimmed.endsWith(";") || trimmed.endsWith(".") || trimmed.toLowerCase().endsWith(" and")) {
        trimmed = trimmed.toLowerCase().endsWith(" and")
          ? trimmed.substring(0, trimmed.length - 3).trim()
          : trimmed.substring(0, trimmed.length - 1).trim();
      }
      if (trimmed) cleanedList.push(trimmed);
    });
  });

  cleanedList.forEach((text, index) => {
    const isLast = index === cleanedList.length - 1;
    const isPenultimate = index === cleanedList.length - 2;
    const ending = isLast ? "." : (isPenultimate ? "; and" : ";");
    html += `
      <p style="text-indent: 36pt; margin: 4pt 0; padding-left: 18pt;"><strong>(${String.fromCharCode(97 + index)})</strong> ${esc(text)}${ending}</p>`;
  });

  // Signature block and verification (the party verifies, even when represented)
  html += `
      ${docSignatureBlock(ctx)}

      <!-- Verification Section -->
      <div style="page-break-before: always; margin-top: 36pt;">
        ${docCourtHeader(ctx)}
        ${docCaption(ctx)}

        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin: 18pt 0;">
          VERIFICATION
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          Personally appeared before the undersigned officer authorized to administer oaths, <strong>${esc(ctx.activeParty)}</strong>, who, being first duly sworn, deposes and states under oath that he/she is the ${ctx.activeRole} in the above-captioned civil action, and that the facts, allegations, and matters set forth in the foregoing ${isDefense ? 'Answer' : 'Complaint'} are true and correct to the best of his/her personal knowledge, information, and belief.
        </p>

        <div style="margin-top: 36pt; float: right; width: 300px; text-align: left; line-height: 1.4;">
          ____________________________________<br>
          <strong>${esc(ctx.activeParty)}</strong>, Affiant${ctx.represented ? "" : ` / ${ctx.activeRole} Pro Se`}
        </div>
        <div style="clear: both;"></div>

        <div style="margin-top: 36pt; line-height: 1.6;">
          Sworn to and subscribed before me<br>
          this _____ day of __________________, 20____.<br><br><br>
          ____________________________________<br>
          NOTARY PUBLIC<br>
          My Commission Expires: _______________
        </div>
      </div>
    </div>
  `;

  createDraft(isDefense ? "answer" : "complaint", docDisplayTitle(docTitle), html);
}
