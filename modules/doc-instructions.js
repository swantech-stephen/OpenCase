// Standard "Instructions" section for discovery documents (interrogatories, requests for production,
// requests for admission). Wording is plain and jurisdiction-neutral; party names and the response
// deadline come from the case. Pure logic with no DOM code, so the browser (DocInstructions.build)
// and the tests (require) share it.
//
//   DocInstructions.build(ctx, kind)  ->  HTML string, or "" when the case turns the section off
//   DocInstructions.daysPhrase(ctx)   ->  "thirty (30) days", for the preamble of each document
//
// kind is "interrogatories", "rfp" or "rfa". ctx is the object from getDocumentContext().
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DocInstructions = api;
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = ["interrogatories", "rfp", "rfa"];
  const DEFAULT_RESPONSE_DAYS = 30; // the federal and common default; states differ, so it is a case setting
  const MAX_RESPONSE_DAYS = 365;

  const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  /** 45 -> "forty-five", up to 99; larger numbers stay as digits */
  function numberWord(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
    return String(n);
  }

  /** The case's response deadline in days: a whole number from 1 to 365, else the default of 30 */
  function responseDays(ctx) {
    const days = Number.parseInt(ctx?.info?.responseDays, 10);
    if (Number.isInteger(days) && days >= 1 && days <= MAX_RESPONSE_DAYS) return days;
    // No setting on the case: the rule of the case's jurisdiction (30 days when unknown)
    const jurisdictions = typeof module === "object" && module.exports ? require("./jurisdictions") : self.Jurisdictions;
    return jurisdictions ? jurisdictions.responseDays(jurisdictions.forInfo(ctx && ctx.info)) : DEFAULT_RESPONSE_DAYS;
  }

  /** "thirty (30) days", "one (1) day" */
  function daysPhrase(ctx) {
    const days = responseDays(ctx);
    const word = numberWord(days);
    return days > 99 ? `${days} days` : `${word} (${days}) ${days === 1 ? "day" : "days"}`;
  }

  /** The section is on unless the case turned it off (cases saved before this setting have none) */
  function isEnabled(ctx) {
    return ctx?.info?.includeInstructions !== false;
  }

  /** The instructions as HTML strings, in order. Edit the wording here. */
  function instructionList(ctx, kind) {
    const responding = ctx.opposingRole || "Defendant";
    const asking = ctx.activeRole || "Plaintiff";
    const days = daysPhrase(ctx);
    const list = [];

    if (kind === "interrogatories") {
      list.push(`Answer each interrogatory separately and fully, in writing and under oath, within ${days} after service. Sign the answers, and sign any objections through Your attorney if You have one.`);
      list.push(`Answer from all information available to You, including information held by Your agents, representatives and attorneys, and not only from Your personal knowledge. If You cannot answer an interrogatory in full after a reasonable search for the information, answer as fully as You can, say what You could not answer and why, and Identify who may have the missing information.`);
    } else if (kind === "rfp") {
      list.push(`Serve a written response to each request, and produce the Documents requested, within ${days} after service. Send complete copies to the address in the signature block below, unless the parties agree on another place and manner.`);
      list.push(`Produce every responsive Document in Your possession, custody or control. If no Document responds to a request, say so in Your response to that request. If a responsive Document once existed but has been lost, discarded or destroyed, Identify it and state when and how that happened.`);
      list.push(`Produce Documents as they are kept in the usual course of business, or organize and label them to match the numbered requests. Produce electronically stored information in a reasonably usable form, such as its native format or searchable PDF, with its metadata intact. Number or label each page so it can be Identified.`);
    } else {
      list.push(`Respond to each request separately and in writing within ${days} after service. For each request, either admit it, deny it, or state in detail why You cannot admit or deny it.`);
      list.push(`A denial must fairly answer the substance of the request. If only part of a request is true, admit that part and deny or qualify the rest. You may say You lack knowledge or information only if You have made a reasonable inquiry and what You know or can easily learn is not enough to admit or deny.`);
    }

    list.push(`State every objection with specificity. Give the reason for the objection, answer or produce whatever is not objectionable, and say whether anything is being withheld because of the objection. A general objection that does not say why a particular request is objectionable does not meet this instruction.`);

    if (kind !== "rfa") {
      const withheld = kind === "rfp" ? "Documents" : "information";
      list.push(`If You withhold any ${withheld} because of the attorney-client privilege, the work-product protection or any other privilege or protection, say so in Your response and provide a privilege log. For each item, state its date, author, recipients, type and general subject matter, and the privilege claimed, in enough detail to let ${asking} and the Court assess the claim without revealing the protected content.`);
    }

    list.push(`These requests are continuing. If You learn that a response was incomplete or incorrect when made, or has become so, supplement or correct it promptly, as the applicable rules require.`);

    if (kind === "rfa") {
      list.push(`<strong>Failure to respond.</strong> Each matter in these requests will be deemed admitted unless, within ${days} after service, You serve a written answer or objection addressed to that matter. A matter that is admitted, or deemed admitted, is conclusively established for this Action unless the Court allows the admission to be withdrawn or amended.`);
    }

    // The responding party is named once so the section reads as addressed to them
    return [`The following instructions apply to ${responding}’s response to each request below.`, ...list];
  }

  function build(ctx, kind) {
    if (!isEnabled(ctx)) return "";
    if (!KINDS.includes(kind)) throw new Error(`Unknown discovery document kind: ${kind}`);
    const [intro, ...steps] = instructionList(ctx, kind);
    const items = steps.map((text, idx) => `
        <p style="text-indent: 36pt; margin: 0 0 8pt 0; page-break-inside: avoid;">
          ${idx + 1}. ${text}
        </p>`).join("");
    return `
      <div data-section="instructions" style="color: #000; background: #fff; line-height: 1.5;">
        <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase; page-break-after: avoid;">
          INSTRUCTIONS
        </div>
        <p style="text-indent: 36pt; margin: 0 0 8pt 0; page-break-inside: avoid; page-break-after: avoid;">
          ${escapeHtml(intro)}
        </p>${items}
      </div>`;
  }

  return { build, daysPhrase, responseDays, isEnabled, instructionList, DEFAULT_RESPONSE_DAYS, KINDS };
});
