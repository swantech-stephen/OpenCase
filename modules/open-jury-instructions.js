// Function Module: makeJuryInstructions, makeVerdictForm (issue #181)
// Captioned drafts of proposed jury instructions (element by element, from the case board) and a verdict form.
// The logic is in jury-instructions.js; the binder includes the latest of each (export-printable-binder.js).
const juryStyle = "font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;";
const juryPartyName = (ctx, side) => (side === "DEFENDANT" ? ctx.defendant || "Defendant" : ctx.plaintiff || "Plaintiff");

window.makeJuryInstructions = function makeJuryInstructions() {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const claims = JuryInstructions.claims(caseData);
  if (!claims.length) { notify("Add the claims (counts) first.", "info"); return null; }
  const title = "PROPOSED JURY INSTRUCTIONS";
  const pattern = `[Pattern instruction${ctx.jurisdiction && ctx.jurisdiction.name ? ` (${esc(ctx.jurisdiction.name)})` : ""}: cite]`;
  const body = claims.map((c, i) => `
    <div style="margin-top: 18pt;">
      <p style="text-align: center;"><strong>REQUEST TO CHARGE NO. ${i + 1}</strong><br>${esc(c.label)}: ${esc(c.title)}</p>
      <p style="text-indent: 36pt;">${esc(juryPartyName(ctx, c.side))} claims ${esc(c.title.charAt(0).toLowerCase() + c.title.slice(1))}. To recover on this claim, ${esc(juryPartyName(ctx, c.side))} must prove each of the following by a preponderance of the evidence:</p>
      ${c.hasElements ? `<ol>${c.elements.map(e => `<li>${esc(e)}</li>`).join("")}</ol>` : `<ol><li>[Element]</li><li>[Element]</li></ol><p><em>Drafting note: this claim has no elements on the case board yet.</em></p>`}
      <p style="text-indent: 36pt;">If you find that ${esc(juryPartyName(ctx, c.side))} has proved each of these elements, your verdict on this claim should be for ${esc(juryPartyName(ctx, c.side))}. If ${esc(juryPartyName(ctx, c.side))} has failed to prove any one of them, your verdict on this claim should be for ${esc(juryPartyName(ctx, c.side === "DEFENDANT" ? "PLAINTIFF" : "DEFENDANT"))}.</p>
      <p style="font-size: 10pt;">Authority: ${pattern}</p>
      <p style="font-size: 10pt;">GIVEN ____ &nbsp; REFUSED ____ &nbsp; MODIFIED ____</p>
    </div>`).join("");
  const html = `<div data-template="jury-instructions" style="${juryStyle}">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p style="text-indent: 36pt;">${esc(ctx.activeParty || ctx.activeRole)} requests that the Court give the following instructions to the jury, and reserves the right to supplement or withdraw them in light of the evidence at trial.</p>
    ${body}
    ${chrome.signatureBlock(ctx)}
  </div>`;
  createDraft("jury-instructions", "Proposed Jury Instructions", html);
  notify("Drafted the proposed jury instructions.", "success");
  return html;
};

window.makeVerdictForm = function makeVerdictForm() {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const v = JuryInstructions.verdict(caseData);
  if (!v.questions.length) { notify("Add the claims (counts) first.", "info"); return null; }
  const title = "VERDICT FORM";
  const questions = v.questions.map((q, i) => `
    <p style="margin-top: 14pt;"><strong>${i + 1}.</strong> On ${esc(q.label)} (${esc(q.title)}), do you find for ${esc(juryPartyName(ctx, q.side))}?</p>
    <p style="margin-left: 36pt;">______ Yes &nbsp;&nbsp; ______ No</p>`).join("");
  const dmg = v.damages.map(c => `<tr><td style="padding: 4pt 0;">${esc(c)}</td><td style="padding: 4pt 0; text-align: right;">$______________</td></tr>`).join("");
  const html = `<div data-template="verdict-form" style="${juryStyle}">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p>We, the jury, answer the questions submitted to us as follows:</p>
    ${questions}
    <p style="margin-top: 14pt;"><strong>${v.questions.length + 1}.</strong> If you answered "Yes" to any question above, state the amount of damages you award, if any:</p>
    <table style="margin-left: 36pt; width: 70%; border-collapse: collapse;">${dmg}<tr><td style="padding: 4pt 0;"><strong>Total</strong></td><td style="padding: 4pt 0; text-align: right;">$______________</td></tr></table>
    <p style="margin-top: 24pt;">SO SAY WE ALL, this ____ day of ______________, 20___.</p>
    <p style="margin-top: 24pt;">______________________________<br>Foreperson</p>
  </div>`;
  createDraft("verdict-form", "Verdict Form", html);
  notify("Drafted the verdict form.", "success");
  return html;
};
