// Standard "Definitions" section for discovery documents (interrogatories, requests for production,
// requests for admission). Wording is plain and jurisdiction-neutral; party names come from the case.
// Pure logic with no DOM code, so the browser (DocDefinitions.build) and the tests (require) share it.
//
//   DocDefinitions.build(ctx, kind)  ->  HTML string, or "" when the case turns the section off
//
// kind is "interrogatories", "rfp" or "rfa". ctx is the object from getDocumentContext().
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DocDefinitions = api;
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = ["interrogatories", "rfp", "rfa"];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  /** The section is on unless the case turned it off (cases saved before this setting have none) */
  function isEnabled(ctx) {
    return ctx?.info?.includeDefinitions !== false;
  }

  /** A party's name for use in running text, with a fill-in when the case info is still blank */
  function partyName(name, role) {
    return name ? escapeHtml(name) : `[${role}]`;
  }

  /** The definitions as [term, text] pairs of HTML. Edit the wording here. */
  function definitionList(ctx, kind) {
    const responding = ctx.opposingRole || "Defendant";
    const respondingName = partyName(ctx.opposingParty, responding);
    const plaintiffName = partyName(ctx.plaintiff, "Plaintiff");
    const defendantName = partyName(ctx.defendant, "Defendant");
    const court = [ctx.info?.courtType, ctx.countyName ? `${ctx.countyName} County` : ""].filter(Boolean).map(escapeHtml).join(", ");
    const action = ctx.caseNo
      ? `this lawsuit, Civil Action File No. ${escapeHtml(ctx.caseNo)}${court ? `, pending in the ${court}` : ""}`
      : `this lawsuit${court ? `, pending in the ${court}` : ""}`;

    const list = [
      ["“You” and “Your”", `mean ${responding} ${respondingName} and anyone acting or purporting to act on ${responding}’s behalf, including agents, representatives, employees, insurers, investigators and, unless the information is privileged, attorneys.`],
      ["“Plaintiff”", `means ${plaintiffName}.`],
      ["“Defendant”", `means ${defendantName}.`],
      ["“Action”", `means ${action}.`],
      ["“Document”", `has the broadest meaning the rules allow. It means any written, recorded, graphic or electronic material of any kind, including electronically stored information such as emails, text and chat messages, social media content, photographs, audio and video recordings, spreadsheets, databases and computer files. A draft or a copy that differs from the original in any way is a separate Document.`],
      ["“Communication”", `means any transmission of information by any means, whether oral, written or electronic, including letters, emails, text messages, voicemail, social media messages, telephone calls and in-person conversations.`],
      ["“Person”", `means any natural person, business, corporation, partnership, association, government body or other entity.`],
      ["“Identify”", `has these meanings. For a natural person, state the full name, last known address and telephone number, employer and job title, and relationship to You. For an entity, state its full name, form of organization, and the address of its principal place of business. For a Document, state its type, date, author, recipients and subject matter, and who has it now; or, if You produce it, give the number or label by which it can be found.`],
      ["“Relating to”", `means concerning, referring to, describing, evidencing, constituting, reflecting, supporting or contradicting, in whole or in part.`],
      ["“And” and “or”", `are both conjunctive and disjunctive. “Any” and “all” each mean “any and all.” “Including” means “including without limitation.” Each is to be read so that it brings more, not fewer, matters within the scope of a request.`],
      ["Singular, plural and tense.", `The singular includes the plural and the plural includes the singular. The use of any tense of a verb includes every other tense. Words of any gender include every gender.`]
    ];

    if (kind === "rfp") {
      list.splice(5, 0, ["“Possession, custody or control”", `includes Documents You hold, Documents You have the legal right or practical ability to obtain, and Documents held for You by an attorney, accountant, agent or other third party.`]);
    }
    if (kind === "rfa") {
      list.splice(4, 0, ["“Admit”", `means to state that the matter described is true. A matter that is only partly true must be admitted to the extent it is true.`]);
    }
    return list;
  }

  function build(ctx, kind) {
    if (!isEnabled(ctx)) return "";
    if (!KINDS.includes(kind)) throw new Error(`Unknown discovery document kind: ${kind}`);
    const items = definitionList(ctx, kind).map(([term, text], idx) => `
        <p style="text-indent: 36pt; margin: 0 0 8pt 0; page-break-inside: avoid;">
          ${idx + 1}. <strong>${term}</strong> ${text}
        </p>`).join("");
    return `
      <div data-section="definitions" style="color: #000; background: #fff; line-height: 1.5;">
        <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase; page-break-after: avoid;">
          DEFINITIONS
        </div>
        <p style="text-indent: 36pt; margin: 0 0 8pt 0; page-break-inside: avoid; page-break-after: avoid;">
          The following definitions apply to every request below, whether or not the defined word is capitalized.
        </p>${items}
      </div>`;
  }

  return { build, isEnabled, definitionList, KINDS };
});
