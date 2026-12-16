// Registry and engine for court document templates (issue #50). Each template declares its id, phase, title, format
// (court filing, letter, agreement or internal memo), the sections it contains, the case fields it needs, the extra
// details it asks for when generated, and an optional AI drafting instruction. Wording is generic and jurisdiction
// neutral: Georgia (O.C.G.A.) by default, the Federal Rules of Civil Procedure when the court is federal. Anything the
// case does not supply is left as a [bracketed placeholder]. No case law is cited.
//
// Pure logic with no DOM code, so the browser (window.DocTemplates) and the tests (require) share it. The
// court-specific pieces (court header, caption, signature block, certificate of service) are passed in as `chrome`, so
// the window functions in doc-court-header.js, doc-caption.js and the others are reused rather than copied:
//
//   DocTemplates.render(template, ctx, data, chrome)   ->  HTML string
//   DocTemplates.missingFields(template, ctx, caseData) ->  [{ label, field }]
//   DocTemplates.aiRequest(template, ctx, data)        ->  { messages, response_format } or null
//   DocTemplates.parseAiResult(template, result)       ->  { sectionId: text }
//
// ctx is the object from getDocumentContext(). data is { inputs, counts, facts, ai, today, pleadingPaper } (all optional).
// chrome is { courtHeader, caption, titleBlock, signatureBlock, certificateOfService, appearance, signerLines,
// addressLines, countHeading, factText }.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DocTemplates = api;
})(typeof self !== "undefined" ? self : this, function () {
  const MAX_AI_SECTION_CHARS = 6000;

  const PHASES = [
    { id: "pre-litigation", label: "Phase 1: Pre-litigation and client intake", blurb: "Establish the representation, preserve evidence and assess the case." },
    { id: "pleadings", label: "Phase 2: Pleadings and case initiation", blurb: "Start the case, serve it, and respond to it." },
    { id: "discovery", label: "Phase 3: Discovery", blurb: "Formal requests to the other side (already built into the workspace)." }
  ];

  const str = (value) => String(value ?? "").trim();

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  const lines = (text) => str(text).split("\n").map(line => line.trim()).filter(Boolean);

  /** Federal court when the case's jurisdiction (or court) says so */
  function isFederal(ctx) {
    return ctx?.jurisdiction?.kind === "federal" || ctx?.info?.federal === true || /federal|united states district|u\.s\. district/i.test(str(ctx?.info?.courtType) + " " + str(ctx?.jurisdiction?.name));
  }

  /** The rule citations for a case: only ones that are certain */
  function rules(ctx) {
    if (isFederal(ctx)) return { mtd: "Fed. R. Civ. P. 12(b)(6)", mtdTiming: "Fed. R. Civ. P. 12(b)", process: "Fed. R. Civ. P. 4", proof: "Fed. R. Civ. P. 4(l)", summons: "Fed. R. Civ. P. 4(b)", name: "the Federal Rules of Civil Procedure" };
    if (isGeorgia(ctx)) return { mtd: "O.C.G.A. § 9-11-12(b)(6)", mtdTiming: "O.C.G.A. § 9-11-12(b)", process: "O.C.G.A. § 9-11-4", proof: "O.C.G.A. § 9-11-4(g)", summons: "O.C.G.A. § 9-11-4(a)", name: "the Georgia Civil Practice Act, O.C.G.A. § 9-11-1 et seq." };
    // Other states: these rule numbers are not on record here, so leave bracketed placeholders rather than guess
    const name = str(ctx?.jurisdiction?.rules?.name) || "the applicable rules of civil procedure";
    return {
      mtd: "[rule on dismissal for failure to state a claim]", mtdTiming: "[rule on raising defenses by motion]",
      process: "[rule on service of process]", proof: "[rule on proof of service]", summons: "[rule on issuance of summons]",
      name: /^the /i.test(name) ? name : `the ${name}`
    };
  }

  /** Georgia when the case says so, or when no jurisdiction is set (older cases) */
  function isGeorgia(ctx) {
    return !isFederal(ctx) && (!ctx?.jurisdiction?.id || ctx.jurisdiction.id === "GA");
  }

  // --- Case fields a template can require ---------------------------------------------------------

  const has = (value) => Boolean(str(value));
  const hasCounts = (caseData) => (caseData?.counts || []).some(count => str(count?.title) || str(count?.description));
  const hasRelief = (caseData) => Array.isArray(caseData?.relief) ? caseData.relief.length > 0 : has(caseData?.relief);

  // `field` is the id of the case-details input to scroll to. byPreflight: preflightDocument() already checks it.
  const REQUIREMENTS = {
    plaintiff: { label: "Plaintiff", field: "info-plaintiff", base: true, ok: (ctx) => has(ctx.plaintiff) },
    defendant: { label: "Defendant", field: "info-defendant", base: true, ok: (ctx) => has(ctx.defendant) },
    county: { label: "County", field: "info-county", base: true, ok: (ctx) => has(ctx.countyName) },
    counselName: { label: "Attorney name", field: "info-counselName", base: true, applies: (ctx) => ctx.represented, ok: (ctx) => has(ctx.info?.counselName) },
    counselBarNumber: { label: (ctx) => str(ctx?.jurisdiction?.barLabel) || "Georgia Bar No.", field: "info-counselBarNumber", base: true, applies: (ctx) => ctx.represented, ok: (ctx) => has(ctx.info?.counselBarNumber) },
    caseNumber: { label: "Case / docket number", field: "info-caseNumber", byPreflight: true, ok: (ctx) => has(ctx.caseNo) },
    counts: { label: "At least one count", field: "new-count-title", byPreflight: true, ok: (ctx, caseData) => hasCounts(caseData) },
    relief: { label: "Prayer for relief", field: "edit-relief-val", byPreflight: true, ok: (ctx, caseData) => hasRelief(caseData) },
    filerAddress: { label: "Mailing address", field: "info-filerAddress", ok: (ctx) => has(ctx.info?.filerAddress) },
    filerEmail: { label: "Email", field: "info-filerEmail", ok: (ctx) => has(ctx.info?.filerEmail) },
    serveOnName: { label: "Name to serve documents on", field: "info-serveOnName", ok: (ctx) => has(ctx.info?.serveOnName) },
    serveOnAddress: { label: "Address to serve documents on", field: "info-serveOnAddress", ok: (ctx) => has(ctx.info?.serveOnAddress) }
  };

  /** What is missing for a template: the always-needed party and county details, plus the template's own `needs` */
  function missingFields(template, ctx, caseData, { extrasOnly = false } = {}) {
    const tokens = [...Object.keys(REQUIREMENTS).filter(key => REQUIREMENTS[key].base), ...(template.needs || [])];
    const seen = new Set();
    const missing = [];
    for (const token of tokens) {
      const req = REQUIREMENTS[token];
      if (!req || seen.has(token)) continue;
      seen.add(token);
      if (req.applies && !req.applies(ctx)) continue;
      if (extrasOnly && (req.base || req.byPreflight)) continue;
      if (!req.ok(ctx, caseData)) missing.push({ label: typeof req.label === "function" ? req.label(ctx) : req.label, field: req.field });
    }
    return missing;
  }

  // --- Writing helpers ----------------------------------------------------------------------------

  /** Builders for the pieces of HTML a section is made of. Text passed to them is trusted HTML: escape inputs first. */
  function makeWriter(format) {
    let count = 0;
    const margin = format === "filing" ? "6pt 0" : "8pt 0";
    const indent = format === "filing" || format === "agreement" ? "text-indent: 36pt; " : "";
    return {
      p: (html) => `<p style="${indent}margin: ${margin};">${html}</p>`,
      plain: (html) => `<p style="margin: ${margin};">${html}</p>`,
      numbered: (html) => `<p style="${indent}margin: ${margin};"><strong>${++count}.</strong> ${html}</p>`,
      bullet: (html) => `<p style="margin: 4pt 0 4pt 36pt; text-indent: -14pt;">&bull; ${html}</p>`,
      sub: (label, html) => `<p style="margin: 4pt 0 4pt 54pt; text-indent: -22pt;">${label} ${html}</p>`,
      table: (header, rows) => `
        <table style="width: 100%; border-collapse: collapse; margin: 8pt 0; font-size: 11pt; line-height: 1.3;">
          <thead><tr>${header.map(h => `<th style="border: 1px solid #000; padding: 4pt; text-align: left;">${h}</th>`).join("")}</tr></thead>
          <tbody>${rows.map(row => `<tr>${row.map(cell => `<td style="border: 1px solid #000; padding: 4pt; vertical-align: top;">${cell}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>`
    };
  }

  const bracket = (text) => `[${escapeHtml(text)}]`;
  /** The value, escaped, or a [placeholder] when it is blank */
  const val = (value, placeholder) => (str(value) ? escapeHtml(str(value)) : bracket(placeholder));

  /** The reader's context for a section builder */
  function makeContext(ctx, data, chrome) {
    const d = data || {};
    return {
      ctx, data: d, chrome,
      inputs: d.inputs || {},
      counts: d.counts || [],
      facts: d.facts || [],
      today: str(d.today) || "[Date]",
      rules: rules(ctx),
      federal: isFederal(ctx),
      georgia: isGeorgia(ctx),
      esc: escapeHtml, val, bracket, lines,
      caseTitle: `${val(ctx.plaintiff, "Plaintiff")} v. ${val(ctx.defendant, "Defendant")}`,
      court: [ctx.info?.courtType, ctx.countyName ? `${ctx.countyName} County` : ""].filter(Boolean).map(escapeHtml).join(", ") || bracket("Court"),
      docketRef: `${isGeorgia(ctx) ? "Civil Action File No." : "Case No."} ${ctx.caseNo ? escapeHtml(ctx.caseNo) : "[not yet assigned]"}`
    };
  }

  /** Lawyer or pro se party's letterhead lines (name, firm, address, phone, email) */
  function fromLines(c) {
    const { ctx, chrome } = c;
    const info = ctx.info || {};
    const name = ctx.represented ? [info.counselName, info.counselFirm].filter(Boolean).map(escapeHtml) : [escapeHtml(ctx.activeParty || "")].filter(Boolean);
    return [
      ...(name.length ? name : [bracket("Sender name")]),
      ...chrome.addressLines(info.filerAddress, [bracket("Street Address"), bracket("City, State ZIP")]),
      `Telephone: ${val(info.filerPhone, "Phone")}`,
      `Email: ${val(info.filerEmail, "Email")}`
    ];
  }

  /** The opposing party (or their counsel) as a mailing block */
  function recipientLines(c) {
    const { ctx, chrome } = c;
    const info = ctx.info || {};
    return [
      `<strong>${val(info.serveOnName || ctx.opposingParty, ctx.opposingRole)}</strong>`,
      ...chrome.addressLines(info.serveOnAddress, [bracket("Address"), bracket("City, State ZIP")])
    ];
  }

  function closing(c, word = "Sincerely,") {
    return `<div style="margin-top: 24pt; line-height: 1.4;">${word}<br><br><br>____________________________________<br>${c.chrome.signerLines(c.ctx).join("<br>")}</div>`;
  }

  const FEE_ARRANGEMENTS = ["Hourly", "Flat fee", "Contingent fee"];

  // --- Phase 1: pre-litigation ---------------------------------------------------------------------

  const retainer = {
    id: "retainer-agreement",
    phase: "pre-litigation",
    title: "Retainer / Engagement Agreement",
    description: "Establishes the attorney-client relationship: scope of work, fee structure and trust deposit terms.",
    format: "agreement",
    needs: ["counselName", "filerAddress"],
    inputs: [
      { id: "scope", label: "Scope of the representation", multiline: true, hint: "One item per line. Left blank, it is drafted from the case's counts." },
      { id: "feeType", label: "Fee arrangement", type: "select", options: FEE_ARRANGEMENTS },
      { id: "feeTerms", label: "Rate, flat amount or percentage", hint: "e.g. $350 per hour, $5,000, or 33 1/3%" },
      { id: "trustDeposit", label: "Trust deposit (retainer)", hint: "e.g. $2,500" },
      { id: "clientAddress", label: "Client address", multiline: true }
    ],
    ai: null,
    docTitle: () => "ATTORNEY-CLIENT ENGAGEMENT AGREEMENT",
    intro: (c) => c.w.p(`This Engagement Agreement (the “Agreement”) is made on ${escapeHtml(c.today)} between <strong>${val(c.ctx.activeParty, "Client")}</strong> (“Client”) and <strong>${val(c.ctx.info?.counselFirm || c.ctx.info?.counselName, "Law Firm")}</strong> (“Attorney”).`),
    sections: [
      {
        id: "scope", heading: "1. Scope of representation",
        build: (c) => {
          const items = c.lines(c.inputs.scope);
          const fromCounts = c.counts.map((count, i) => c.esc(count.title || `Claim ${i + 1}`));
          const list = items.length ? items.map(escapeHtml) : fromCounts;
          return c.w.p(`Client engages Attorney to represent Client as ${c.ctx.activeRole} in the matter of ${c.caseTitle}, ${c.court}${c.ctx.caseNo ? `, ${c.docketRef}` : ""}, and in the following specific work:`)
            + (list.length ? list.map(item => c.w.bullet(item)).join("") : c.w.bullet(c.bracket("Describe the claims or defenses and the stages of the case covered")))
            + c.w.p(`Unless the parties agree in writing, this representation does not include appeals, collection of any judgment, or matters outside the scope described above.`);
        }
      },
      {
        id: "fees", heading: "2. Fees",
        build: (c) => {
          const type = c.inputs.feeType || FEE_ARRANGEMENTS[0];
          const terms = c.val(c.inputs.feeTerms, type === "Hourly" ? "hourly rate" : type === "Flat fee" ? "flat fee amount" : "percentage");
          if (type === "Flat fee") {
            return c.w.p(`Client will pay Attorney a flat fee of ${terms} for the scope of work in Section 1. The flat fee does not include the costs described in Section 4.`);
          }
          if (type === "Contingent fee") {
            return c.w.p(`Attorney’s fee is contingent on a recovery. Attorney will receive ${terms} of any gross recovery by settlement or judgment. If there is no recovery, Client owes no attorney’s fee. This Agreement states in writing the method by which the fee is determined, including whether expenses are deducted before or after the fee is calculated: ${c.bracket("before / after")}.`)
              + c.w.p(`Client remains responsible for the costs in Section 4 unless the parties agree otherwise in writing: ${c.bracket("costs advanced by Attorney and repaid from the recovery / costs paid by Client")}.`);
          }
          return c.w.p(`Client will pay Attorney at the rate of ${terms}, billed in increments of ${c.bracket("one-tenth of an hour")}. Other lawyers and staff will be billed at their standard rates: ${c.bracket("rates for associates, paralegals")}. Attorney will send an itemized statement ${c.bracket("monthly")} and payment is due within ${c.bracket("30")} days. These rates may change on ${c.bracket("30")} days’ written notice.`);
        }
      },
      {
        id: "trust", heading: "3. Trust deposit",
        build: (c) => c.w.p(`Client will deposit ${c.val(c.inputs.trustDeposit, "trust deposit amount")} with Attorney before work begins. Attorney will hold the deposit in a client trust account, will not mix it with Attorney’s own funds, and will apply it only to fees and costs as they are billed. Any unearned balance will be refunded to Client when the representation ends. Client may ask for an accounting of the trust account at any time.`)
      },
      {
        id: "costs", heading: "4. Costs and expenses",
        build: (c) => c.w.p(`In addition to fees, Client is responsible for the costs of the matter, such as court filing fees, service of process, court reporters and transcripts, expert witnesses, copying, and travel. Attorney will get Client’s approval before incurring any single cost over ${c.bracket("$500")}.`)
      },
      {
        id: "responsibilities", heading: "5. Client responsibilities",
        build: (c) => c.w.p(`Client agrees to be truthful and complete with Attorney, to cooperate in the case, to keep Attorney informed of Client’s current address, telephone number and email, to provide documents and information promptly, to attend hearings, depositions and mediation when needed, and to keep every document and electronic record that may relate to the matter. Client must not delete or alter any such record.`)
      },
      {
        id: "communication", heading: "6. Communication and no guarantee",
        build: (c) => c.w.p(`Attorney will keep Client reasonably informed, respond to Client’s questions promptly, and consult with Client on important decisions. Client decides whether to settle. Attorney has made no promise or guarantee about the outcome. Any statement about the likely result is an opinion only.`)
      },
      {
        id: "termination", heading: "7. Ending the representation",
        build: (c) => c.w.p(`Client may end the representation at any time by written notice. Attorney may withdraw as ${c.georgia ? "the Georgia Rules of Professional Conduct" : "the applicable rules of professional conduct"} and the Court allow, including if Client does not pay as agreed, does not cooperate, or insists on a course of action Attorney considers improper. Client remains responsible for fees and costs incurred before the end of the representation, and Attorney will take reasonable steps to protect Client’s interests when it ends. Client’s file will be kept for ${c.bracket("six")} years after the matter closes and may then be destroyed without further notice.`)
      },
      {
        id: "disputes", heading: "8. Fee disputes and entire agreement",
        build: (c) => c.w.p(`Any dispute about fees will be handled by ${c.bracket("negotiation, then the State Bar fee arbitration program / court")}. This Agreement is the entire agreement between Client and Attorney about this matter. It may be changed only in writing signed by both. ${c.federal ? c.bracket("State") + " law" : c.esc(str(c.ctx.jurisdiction?.lawName) || "Georgia law")} governs it.`)
      },
      {
        id: "signatures", heading: "Signatures",
        build: (c) => `
          <div style="display: flex; gap: 36pt; margin-top: 18pt; line-height: 1.5;">
            <div style="flex: 1;">CLIENT<br><br><br>____________________________________<br><strong>${c.val(c.ctx.activeParty, "Client name")}</strong><br>${c.inputs.clientAddress ? c.lines(c.inputs.clientAddress).map(escapeHtml).join("<br>") : c.bracket("Client address")}<br>Date: _______________</div>
            <div style="flex: 1;">ATTORNEY<br><br><br>____________________________________<br>${c.chrome.signerLines(c.ctx).join("<br>")}<br>Date: _______________</div>
          </div>`
      }
    ]
  };

  const litigationHold = {
    id: "litigation-hold",
    phase: "pre-litigation",
    title: "Litigation Hold Notice",
    description: "Directs custodians to preserve all physical and electronic evidence: custodians, date range and subject matter.",
    format: "letter",
    needs: ["filerAddress", "filerEmail"],
    inputs: [
      { id: "custodians", label: "Custodians (who receives the notice)", multiline: true, hint: "One name or role per line" },
      { id: "dateFrom", label: "Preserve records from", hint: "e.g. January 1, 2024" },
      { id: "dateTo", label: "Through", hint: "e.g. the present, and going forward" },
      { id: "subject", label: "Subject matter", multiline: true, hint: "What the dispute is about, in a sentence or two" },
      { id: "systems", label: "Known systems and devices (optional)", multiline: true, hint: "e.g. company email, Slack, laptops, phones, shared drive" }
    ],
    ai: null,
    docTitle: () => "LITIGATION HOLD NOTICE",
    sections: [
      {
        id: "header", heading: "",
        build: (c) => {
          const custodians = c.lines(c.inputs.custodians);
          return `<div style="margin-bottom: 12pt; line-height: 1.5;"><strong>DATE:</strong> ${c.esc(c.today)}<br>
            <strong>TO:</strong> ${custodians.length ? custodians.map(escapeHtml).join("; ") : c.bracket("Custodians")}<br>
            <strong>FROM:</strong> ${fromLines(c)[0]}<br>
            <strong>RE:</strong> ${c.caseTitle}${c.ctx.caseNo ? `, ${c.docketRef}` : ""}: Legal hold. Do not delete or discard documents.</div>
            <p style="margin: 8pt 0; font-weight: bold;">PRIVILEGED AND CONFIDENTIAL. THIS NOTICE REQUIRES YOUR IMMEDIATE ATTENTION.</p>`;
        }
      },
      {
        id: "purpose", heading: "Why you are receiving this notice",
        build: (c) => c.w.plain(`${c.val(c.ctx.activeParty, "Our client")} is involved in, or reasonably expects, a legal dispute with ${c.val(c.ctx.opposingParty, "the other party")} concerning the following: ${c.val(c.inputs.subject, "describe the subject matter of the dispute")}. You have been identified as someone who may have information that relates to it. The law requires that all potentially relevant information be preserved from the moment a dispute is reasonably anticipated. Failing to do so can lead to serious penalties, including court sanctions.`)
      },
      {
        id: "period", heading: "What period it covers",
        build: (c) => c.w.plain(`This notice covers information created, sent, received or changed from ${c.val(c.inputs.dateFrom, "start date")} through ${c.val(c.inputs.dateTo, "end date, or “the present, and going forward”")}. If you are unsure whether something falls in that period, keep it.`)
      },
      {
        id: "what", heading: "What you must keep",
        build: (c) => c.w.plain(`Keep every document, communication and item of data, in any form, that relates to the subject matter above. This includes, for example:`)
          + ["Emails, attachments and calendar entries", "Text, chat and messaging-app messages (SMS, iMessage, WhatsApp, Slack, Teams and similar)", "Letters, notes, notebooks, memos and handwritten records", "Contracts, invoices, receipts, payment and bank records", "Photographs, video and audio recordings, and voicemail", "Word-processing files, spreadsheets, presentations and databases, including drafts and earlier versions", "Social media posts, messages and account data", "Files on computers, phones, tablets, USB drives, external drives, and cloud storage"].map(i => c.w.bullet(i)).join("")
          + (c.lines(c.inputs.systems).length ? c.w.plain(`Systems and devices known to hold relevant information: ${c.lines(c.inputs.systems).map(escapeHtml).join("; ")}.`) : "")
      },
      {
        id: "do", heading: "What you must do now",
        build: (c) => ["Do not delete, discard, overwrite, alter or destroy anything covered by this notice, and do not let anyone else do so.", "Turn off automatic deletion, including email auto-delete, message expiration settings, and scheduled clean-ups, for the covered information.", "Do not wipe, reset, trade in or replace any phone, computer or other device that may hold covered information without first speaking with us.", "Keep paper documents where they are. Do not reorganize or rewrite them.", "Tell us about any other person, account, device or location that may hold covered information, and about anything covered that has already been lost or deleted.", "Do not forward this notice outside the organization or discuss the dispute with anyone other than counsel."].map(i => c.w.bullet(i)).join("")
      },
      {
        id: "duration", heading: "How long this lasts",
        build: (c) => c.w.plain(`This hold stays in effect until you receive a written release from us. It continues even if the case is settled or filed, and even if you change roles or leave. Direct any question to ${fromLines(c)[0]}, at ${val(c.ctx.info?.filerPhone, "Phone")} or ${val(c.ctx.info?.filerEmail, "Email")}.`)
      },
      {
        id: "acknowledgment", heading: "Acknowledgment",
        build: (c) => c.w.plain(`Please sign and return this notice within ${c.bracket("three")} business days to confirm that you have read it and will comply.`)
          + `<div style="margin-top: 18pt; line-height: 1.5;">I have read this notice and will comply.<br><br>____________________________________<br>Name: ____________________________<br>Date: _______________</div>`
          + closing(c, "Thank you,")
      }
    ]
  };

  const preservationLetter = {
    id: "preservation-letter",
    phase: "pre-litigation",
    title: "Preservation Letter to Opposing Party",
    description: "Demands that the other side preserve evidence before filing: accounts, devices, email domains and specific items.",
    format: "letter",
    needs: ["filerAddress", "serveOnName", "serveOnAddress"],
    inputs: [
      { id: "subject", label: "Subject matter of the dispute", multiline: true, hint: "A sentence or two" },
      { id: "accounts", label: "Accounts and systems", multiline: true, hint: "Email accounts, social media, cloud storage, one per line" },
      { id: "domains", label: "Email domains", hint: "e.g. @example.com" },
      { id: "hardware", label: "Devices and hardware", multiline: true, hint: "Phones, computers, servers, vehicles' data modules, cameras" },
      { id: "items", label: "Specific evidence items", multiline: true, hint: "One per line" },
      { id: "dateFrom", label: "From", hint: "e.g. January 1, 2024" },
      { id: "responseDays", label: "Days to confirm in writing", hint: "default 10" }
    ],
    ai: null,
    docTitle: () => "DEMAND TO PRESERVE EVIDENCE",
    sections: [
      {
        id: "header", heading: "",
        build: (c) => `<div style="line-height: 1.4; margin-bottom: 12pt;">${fromLines(c).join("<br>")}</div>
          <p style="margin: 8pt 0;">${c.esc(c.today)}</p>
          <p style="margin: 8pt 0;"><strong>VIA ${c.bracket("CERTIFIED MAIL, RETURN RECEIPT REQUESTED / EMAIL")}</strong></p>
          <div style="line-height: 1.4; margin-bottom: 12pt;">${recipientLines(c).join("<br>")}</div>
          <p style="margin: 8pt 0;"><strong>Re: Demand to preserve evidence. ${c.caseTitle}${c.ctx.caseNo ? `, ${c.docketRef}` : ""}</strong></p>
          <p style="margin: 8pt 0;">Dear ${c.val(c.ctx.info?.serveOnName || c.ctx.opposingParty, "Recipient")}:</p>`
      },
      {
        id: "intro", heading: "",
        build: (c) => c.w.plain(`${c.ctx.represented ? `This firm represents ${c.val(c.ctx.activeParty, "our client")}` : `I am ${c.val(c.ctx.activeParty, "the party")}, and I write on my own behalf`} in ${c.ctx.caseNo ? "the above matter, which is pending" : "a dispute"} with you concerning ${c.val(c.inputs.subject, "describe the subject matter of the dispute")}. ${c.ctx.caseNo ? "This letter is a formal demand" : "Litigation is reasonably anticipated, and this letter is a formal demand"} that you preserve all evidence that may be relevant to the dispute.`)
      },
      {
        id: "duty", heading: "Your duty to preserve",
        build: (c) => c.w.plain(`You are required by law to preserve documents, data and things that may be relevant to a claim or defense once you know or reasonably should know that litigation is likely. That duty applies now. It overrides any routine retention or deletion policy. If relevant evidence is lost, altered or destroyed, we will ask the Court for every remedy available, which may include sanctions, an instruction that the jury may infer that the lost evidence was unfavorable to you, and an award of fees and costs.`)
      },
      {
        id: "scope", heading: "What you must preserve",
        build: (c) => {
          const parts = [];
          parts.push(c.w.plain(`Preserve all documents, electronically stored information and tangible things that relate in any way to the dispute${c.inputs.dateFrom ? `, from ${c.esc(c.inputs.dateFrom)} to the present and continuing` : ", whenever created"}, including drafts, copies, metadata and communications. This includes at least the following.`));
          const accounts = c.lines(c.inputs.accounts);
          if (accounts.length || c.inputs.domains) parts.push(c.w.plain(`<strong>Accounts and systems.</strong> ${accounts.length ? accounts.map(escapeHtml).join("; ") + "." : ""}${c.inputs.domains ? ` All email on the domain(s) ${c.esc(c.inputs.domains)}.` : ""} This covers email, messaging and chat, social media, cloud storage and backup copies.`));
          const hardware = c.lines(c.inputs.hardware);
          if (hardware.length) parts.push(c.w.plain(`<strong>Devices and hardware.</strong> ${hardware.map(escapeHtml).join("; ")}. Do not wipe, reset, repair, sell, trade in or dispose of any of them, or allow the data on them to be overwritten.`));
          const items = c.lines(c.inputs.items);
          parts.push(c.w.plain(`<strong>Specific items.</strong>`) + (items.length ? items.map(i => c.w.bullet(escapeHtml(i))).join("") : c.w.bullet(c.bracket("List the specific documents, recordings, photographs, physical items and data you are asking to be kept"))));
          return parts.join("");
        }
      },
      {
        id: "steps", heading: "What we ask you to do",
        build: (c) => ["Suspend any automatic deletion, overwriting or recycling of the information described above, including auto-delete settings and backup rotation.", "Issue a written hold to everyone who may have relevant information, including employees, agents, contractors and anyone who handles your accounts or devices.", "Preserve information in its original form with its metadata. Do not move, rename, reformat or “clean up” files.", "If you use a third party to host any of this information, instruct it in writing to preserve it."].map(i => c.w.bullet(i)).join("")
      },
      {
        id: "confirm", heading: "Please confirm in writing",
        build: (c) => c.w.plain(`Please confirm in writing within ${c.esc(String(Number.parseInt(c.inputs.responseDays, 10) > 0 ? Number.parseInt(c.inputs.responseDays, 10) : 10))} days of the date of this letter that you have taken these steps. If any relevant information has already been lost, deleted or altered, tell us what, when and how. Nothing in this letter limits your obligation to preserve other relevant evidence, and nothing in it waives any right or remedy, all of which are reserved.`)
          + closing(c)
      }
    ]
  };

  const caseEvaluation = {
    id: "case-evaluation-memo",
    phase: "pre-litigation",
    title: "Case Evaluation & Risk Memo",
    description: "Internal memo assessing liability, damages, risk, venue and budget. Privileged work product, not filed with the court.",
    format: "memo",
    needs: ["counts"],
    inputs: [],
    ai: {
      sections: ["summary", "claims", "defenses", "risk"],
      instruction: "You are assisting a litigation attorney with a confidential internal case evaluation. For each requested section write plain, candid analysis in short paragraphs, one per line. Use only the facts, counts and exhibits supplied. Where a fact or number is not supplied, say so and use a [bracketed placeholder]. Do not cite case law, and never invent a citation, a statute or a dollar figure."
    },
    docTitle: () => "CASE EVALUATION AND RISK MEMORANDUM",
    sections: [
      {
        id: "header", heading: "",
        build: (c) => `<div style="text-align: center; font-weight: bold; margin-bottom: 12pt;">PRIVILEGED AND CONFIDENTIAL<br>ATTORNEY WORK PRODUCT</div>
          <div style="line-height: 1.5; margin-bottom: 12pt;"><strong>TO:</strong> ${c.val(c.ctx.represented ? c.ctx.info?.counselName : "", "Attorney / file")}<br>
          <strong>FROM:</strong> ${c.bracket("Author")}<br>
          <strong>DATE:</strong> ${c.esc(c.today)}<br>
          <strong>RE:</strong> ${c.caseTitle}, ${c.court}${c.ctx.caseNo ? `, ${c.docketRef}` : ""}. Evaluation of liability, damages and risk.</div>`
      },
      {
        id: "summary", heading: "1. Summary and recommendation",
        build: (c) => c.w.plain(`${c.val(c.ctx.activeParty, "Our client")} is the ${c.ctx.activeRole} in a dispute with ${c.val(c.ctx.opposingParty, "the opposing party")}. ${c.counts.length ? `The case presents ${c.counts.length} ${c.counts.length === 1 ? "claim" : "claims"}: ${c.counts.map((n, i) => c.esc(n.title || `Claim ${i + 1}`)).join("; ")}.` : ""}`)
          + c.w.plain(c.bracket("Bottom line: overall assessment of the merits, likely outcome range and recommended course (file, settle, send a demand, decline)."))
      },
      {
        id: "facts", heading: "2. Key facts",
        build: (c) => c.facts.length ? c.facts.map(f => c.w.bullet(escapeHtml(f))).join("") : c.w.plain(c.bracket("Summarize the key facts and the evidence for each. Add events to the case timeline to have them listed here."))
      },
      {
        id: "claims", heading: "3. Liability analysis by claim",
        build: (c) => c.counts.length
          ? c.w.table(["Claim", "Elements and our evidence", "Strength"], c.counts.map((count, i) => [
              `<strong>${c.esc(c.chrome.countHeading(count, i))}</strong>`,
              c.lines(count.description).length ? c.lines(count.description).map(l => c.chrome.factText(l)).join("<br>") : c.bracket("elements and evidence"),
              c.bracket("Strong / Moderate / Weak")
            ]))
          : c.w.plain(c.bracket("Add the claims as counts in the case to analyze them here."))
      },
      {
        id: "defenses", heading: "4. Anticipated defenses and weaknesses",
        build: (c) => c.w.plain(c.bracket("Defenses the other side is likely to raise, gaps in our proof, credibility concerns, and any limitations, notice or jurisdictional issues."))
      },
      {
        id: "damages", heading: "5. Damages",
        build: (c) => c.w.table(["Category", "Basis", "Amount"], [
          ["Economic damages", c.bracket("documents or calculation"), c.bracket("$")],
          ["Non-economic damages", c.bracket("if recoverable"), c.bracket("$")],
          ["Interest, fees and costs", c.bracket("statute or contract basis"), c.bracket("$")],
          ["<strong>Total exposure / recovery range</strong>", c.bracket("low to high"), c.bracket("$")]
        ]) + c.w.plain(`Collectability of any judgment: ${c.bracket("assets, insurance, ability to pay")}.`)
      },
      {
        id: "venue", heading: "6. Venue and forum",
        build: (c) => c.w.plain(`Current forum: ${c.court}. Presiding judge: ${c.val(c.ctx.info?.judge, "judge not yet assigned")}. ${c.bracket("Alternatives considered (other court, county, arbitration or mediation clause), jurisdiction and venue risks, and anything known about the judge’s practices on the issues in this case.")}`)
      },
      {
        id: "budget", heading: "7. Budget and timeline",
        build: (c) => c.w.table(["Stage", "Estimated time", "Estimated cost"], [
          ["Pleadings and motions to dismiss", c.bracket("months"), c.bracket("$")],
          ["Discovery", c.bracket("months"), c.bracket("$")],
          ["Dispositive motions and mediation", c.bracket("months"), c.bracket("$")],
          ["Trial", c.bracket("days"), c.bracket("$")]
        ])
      },
      {
        id: "risk", heading: "8. Risk assessment and settlement range",
        build: (c) => c.w.plain(c.bracket("Probability of success on each claim, expected value, the cost of proceeding versus settling, and a recommended settlement range and opening position."))
      },
      {
        id: "open", heading: "9. Open questions and next steps",
        build: (c) => ["Confirm the facts above with the client and the documents.", "Issue litigation hold and preservation letters.", "Confirm limitation periods and any pre-suit notice requirements.", c.bracket("Other next steps")].map(i => c.w.bullet(i.startsWith("[") ? i : escapeHtml(i))).join("")
      }
    ]
  };

  // --- Phase 2: pleadings --------------------------------------------------------------------------

  const complaint = {
    id: "complaint", phase: "pleadings", title: "Complaint",
    description: "The initial complaint, built from the case's counts, facts and prayer for relief, with a jury demand and verification.",
    format: "existing", handler: "generateLegalPleading", needs: ["counts", "relief"], inputs: [], ai: null, sections: []
  };
  const answer = {
    id: "answer", phase: "pleadings", title: "Answer and Affirmative Defenses",
    description: "The defendant's answer to each count, with affirmative defenses. Choose Defendant as our side to draft it.",
    format: "existing", handler: "generateLegalPleading", needs: [], inputs: [], ai: null, sections: []
  };

  const summonsRequest = {
    id: "summons-request",
    phase: "pleadings",
    title: "Summons Issuance Request",
    description: "Asks the clerk to issue a summons for each defendant and states how service will be made.",
    format: "filing",
    certificateOfService: false,
    needs: ["serveOnAddress"],
    inputs: [
      { id: "filedOn", label: "Date the complaint was filed", hint: "e.g. March 3, 2026" },
      { id: "serviceAddress", label: "Address where the defendant will be served", multiline: true },
      { id: "serviceMethod", label: "Service will be made by", type: "select", options: ["The sheriff", "A private process server", "Another method"] }
    ],
    ai: null,
    docTitle: () => "REQUEST FOR ISSUANCE OF SUMMONS",
    intro: (c) => c.w.p(`TO THE CLERK OF THE COURT: COMES NOW ${c.chrome.appearance(c.ctx)} and respectfully shows the Court as follows:`),
    sections: [
      {
        id: "request", heading: "",
        build: (c) => {
          const address = c.lines(c.inputs.serviceAddress || c.ctx.info?.serveOnAddress);
          const method = c.inputs.serviceMethod || "The sheriff";
          return [
            c.w.numbered(`${c.val(c.ctx.activeParty, c.ctx.activeRole)} filed the Complaint in this action on ${c.val(c.inputs.filedOn, "date filed")}.`),
            c.w.numbered(`Under ${c.esc(c.rules.summons)}, ${c.federal ? "the clerk must issue a summons for each defendant named in the complaint" : "a summons is issued by the clerk on the filing of the complaint"}. ${c.val(c.ctx.activeParty, c.ctx.activeRole)} requests that the Clerk issue a summons directed to ${c.val(c.ctx.defendant, "Defendant")} and return it for service.`),
            c.w.numbered(`${c.val(c.ctx.defendant, "Defendant")} may be served at: ${address.length ? address.map(escapeHtml).join(", ") : c.bracket("service address")}.`),
            c.w.numbered(`Service will be made by ${c.esc(method.charAt(0).toLowerCase() + method.slice(1))} in the manner provided by ${c.esc(c.rules.process)}. ${c.val(c.ctx.activeParty, c.ctx.activeRole)} will file proof of service promptly after service is made.`),
            c.w.numbered(`A copy of the Complaint for service on each defendant, and the filing and service fees of ${c.bracket("amount")}${c.federal ? "" : `, or an affidavit of indigence under ${c.bracket("applicable statute")}`}, accompany this request.`),
            c.w.p(`WHEREFORE, ${c.ctx.activeRole} respectfully requests that the Clerk issue the summons as set out above.`)
          ].join("");
        }
      }
    ]
  };

  const proofOfService = {
    id: "affidavit-of-service",
    phase: "pleadings",
    title: "Affidavit / Proof of Service",
    description: "The process server’s sworn statement of who was served, when, where and how, with a notary block.",
    format: "filing",
    certificateOfService: false,
    signatureBlock: false,
    needs: ["caseNumber"],
    inputs: [
      { id: "serverName", label: "Name of the person who made service" },
      { id: "personServed", label: "Person served" },
      { id: "dateServed", label: "Date served", hint: "e.g. March 10, 2026" },
      { id: "timeServed", label: "Time served", hint: "e.g. 2:15 p.m." },
      { id: "placeServed", label: "Address where served", multiline: true },
      { id: "method", label: "Manner of service", type: "select", options: ["Personal delivery to the defendant", "Delivery to a person of suitable age and discretion residing at the defendant’s dwelling", "Delivery to an agent authorized to receive service", "Another manner"] },
      { id: "documents", label: "Documents served", hint: "default: Summons and Complaint" }
    ],
    ai: null,
    docTitle: () => "AFFIDAVIT OF SERVICE",
    intro: (c) => c.w.plain(`STATE OF ${c.esc(c.federal ? c.bracket("State") : str(c.ctx.jurisdiction?.name) || "Georgia").toUpperCase()}<br>COUNTY OF ${c.val(c.ctx.countyName, "County").toUpperCase()}`),
    sections: [
      {
        id: "affidavit", heading: "",
        build: (c) => {
          const server = c.val(c.inputs.serverName, "name of person who served");
          return c.w.p(`Personally appeared before the undersigned officer, duly authorized to administer oaths, ${server}, who, after being duly sworn, states under oath as follows:`)
            + [
              `I am over eighteen years of age, I am not a party to this action, and I am competent to make this affidavit. I make it on my own personal knowledge.`,
              `On ${c.val(c.inputs.dateServed, "date")}${c.inputs.timeServed ? ` at ${c.esc(c.inputs.timeServed)}` : ` at ${c.bracket("time")}`}, I served the ${c.val(c.inputs.documents || "Summons and Complaint", "documents")} in the above-styled action upon ${c.val(c.inputs.personServed || c.ctx.defendant, "person served")}.`,
              `Service was made at ${c.lines(c.inputs.placeServed).length ? c.lines(c.inputs.placeServed).map(escapeHtml).join(", ") : c.bracket("address where served")}, by ${c.esc((c.inputs.method || "Personal delivery to the defendant").replace(/^./, ch => ch.toLowerCase()))}.`,
              `The person served ${c.bracket("is / is not")} personally known to me. ${c.bracket("Describe the person served, and any other details of service, such as attempts made before service was completed.")}`,
              `This affidavit is made as proof of service under ${c.esc(c.rules.proof)}.`
            ].map(t => c.w.numbered(t)).join("")
            + `<div style="margin-top: 24pt; float: right; width: 320px; line-height: 1.4;">FURTHER AFFIANT SAYETH NOT.<br><br><br>____________________________________<br>${server}, Affiant</div><div style="clear: both;"></div>
               <div style="margin-top: 24pt; line-height: 1.6;">Sworn to and subscribed before me<br>this _____ day of __________________, 20____.<br><br><br>____________________________________<br>NOTARY PUBLIC<br>My Commission Expires: _______________</div>`;
        }
      }
    ]
  };

  const motionToDismiss = {
    id: "motion-to-dismiss",
    phase: "pleadings",
    title: "Motion to Dismiss for Failure to State a Claim",
    description: "A Rule 12(b)(6) motion in place of an answer, with an incorporated brief that takes each claim in turn.",
    format: "filing",
    certificateOfService: true,
    needs: ["caseNumber", "counts"],
    inputs: [
      { id: "filedOn", label: "Date the complaint was filed", hint: "e.g. March 3, 2026" },
      { id: "servedOn", label: "Date the complaint was served", hint: "e.g. March 10, 2026" }
    ],
    ai: {
      sections: ["argument"],
      instruction: "You are assisting a litigation attorney writing the argument section of a brief supporting a motion to dismiss for failure to state a claim. Take each claim in turn, one heading per claim, and explain which element is not supported by the facts alleged in the complaint. Use only the allegations supplied. Do not cite case law, and never invent a citation. Where authority is needed write [cite controlling authority]. Plain paragraphs, one per line."
    },
    docTitle: (ctx) => `${(ctx.activeRole || "Defendant").toUpperCase()}'S MOTION TO DISMISS FOR FAILURE TO STATE A CLAIM AND INCORPORATED BRIEF IN SUPPORT`,
    intro: (c) => c.w.p(`COMES NOW ${c.chrome.appearance(c.ctx)} and, pursuant to ${c.esc(c.rules.mtd)}, moves this Court to dismiss the Complaint in its entirety for failure to state a claim upon which relief can be granted, and in support shows the Court as follows:`),
    sections: [
      {
        id: "motion", heading: "Motion",
        build: (c) => [
          `${c.val(c.ctx.opposingParty, c.ctx.opposingRole)} filed the Complaint in this action on ${c.val(c.inputs.filedOn, "date filed")}, and ${c.val(c.ctx.activeParty, c.ctx.activeRole)} was served on ${c.val(c.inputs.servedOn, "date served")}.`,
          `${c.federal ? "Under Fed. R. Civ. P. 12(b), a motion asserting the defense of failure to state a claim must be made before a responsive pleading is filed." : `Under ${c.esc(c.rules.mtdTiming)}, the defense of failure to state a claim upon which relief can be granted may be raised by motion made before a responsive pleading is filed.`} This motion is timely and is filed in lieu of an answer.`,
          `The Complaint asserts ${c.counts.length ? `${c.counts.length} ${c.counts.length === 1 ? "count" : "counts"}: ${c.counts.map((n, i) => c.esc(c.chrome.countHeading(n, i))).join("; ")}` : c.bracket("the counts asserted")}.`,
          `As set out in the brief below, the facts alleged, even taken as true, do not state a claim on which relief can be granted. ${c.val(c.ctx.activeParty, c.ctx.activeRole)} therefore asks that the Complaint be dismissed.`
        ].map(t => c.w.numbered(t)).join("")
      },
      {
        id: "brief", heading: "Brief in Support", pageBreakBefore: true,
        build: (c) => `<div style="font-weight: bold; margin-top: 8pt;">A. Introduction</div>`
          + c.w.p(`${c.val(c.ctx.opposingParty, c.ctx.opposingRole)}’s Complaint ${c.bracket("summarize in one or two sentences what the Complaint alleges and why it fails as a matter of law")}.`)
          + `<div style="font-weight: bold; margin-top: 12pt;">B. Allegations of the Complaint</div>`
          + c.w.p(`For purposes of this motion only, the well-pleaded factual allegations of the Complaint are taken as true. ${c.val(c.ctx.activeParty, c.ctx.activeRole)} does not concede them. ${c.bracket("Summarize the material allegations, citing the Complaint by paragraph.")}`)
          + `<div style="font-weight: bold; margin-top: 12pt;">C. Legal standard</div>`
          + c.w.p(`A motion under ${c.esc(c.rules.mtd)} tests the legal sufficiency of the complaint. The Court accepts the well-pleaded facts as true and draws reasonable inferences in the non-movant’s favor, but it need not accept legal conclusions, labels or formulaic recitations of the elements of a claim as true. A complaint must allege facts that, if proved, would entitle the plaintiff to relief on the claim asserted. ${c.bracket("Cite controlling authority for the standard.")}`)
      },
      {
        id: "argument", heading: "", ai: true,
        build: (c) => `<div style="font-weight: bold; margin-top: 12pt;">D. Argument</div>`
          + (c.counts.length ? c.counts.map((count, i) => `<div style="font-weight: bold; margin-top: 10pt; margin-left: 18pt;">${i + 1}. ${c.esc(c.chrome.countHeading(count, i))} fails to state a claim.</div>`
            + c.w.p(`${c.bracket("Identify each element of this claim that the Complaint does not allege facts to support, explain why, and cite controlling authority.")}`)).join("")
            : c.w.p(c.bracket("Argument for each claim.")))
          + `<div style="font-weight: bold; margin-top: 12pt; margin-left: 18pt;">${c.counts.length + 1}. Dismissal should be with prejudice.</div>`
          + c.w.p(c.bracket("State why the defects cannot be cured by amendment, or ask in the alternative for dismissal without prejudice."))
      },
      {
        id: "conclusion", heading: "E. Conclusion",
        build: (c) => c.w.p(`For these reasons, ${c.val(c.ctx.activeParty, c.ctx.activeRole)} respectfully asks that the Court grant this motion and dismiss the Complaint, and grant any further relief the Court finds just and proper.`)
      }
    ]
  };

  // What a certificate of service can cover (issue #123). `list` is the case list whose items, when they are our own
  // requests, get the service date recorded so the other side's deadline counts from it.
  const SERVED_DOCUMENTS = [
    { id: "interrogatories", label: "Our interrogatories", list: "interrogatories", title: (a, o) => `${a}'s Interrogatories to ${o}` },
    { id: "rfp", label: "Our requests for production", list: "documentRequests", title: (a, o) => `${a}'s Requests for Production of Documents to ${o}` },
    { id: "rfa", label: "Our requests for admission", list: "timeline", title: (a, o) => `${a}'s Requests for Admission to ${o}` },
    { id: "interrogatory-answers", label: "Our answers to their interrogatories", title: (a, o) => `${a}'s Answers to ${o}'s Interrogatories` },
    { id: "rfp-responses", label: "Our responses to their requests for production", title: (a, o) => `${a}'s Responses to ${o}'s Requests for Production of Documents` },
    { id: "rfa-responses", label: "Our responses to their requests for admission", title: (a, o) => `${a}'s Responses to ${o}'s Requests for Admission` },
    { id: "production", label: "Our document production", title: (a) => `${a}'s Production of Documents` },
    { id: "privilege-log", label: "Our privilege log", title: (a) => `${a}'s Privilege Log` },
    { id: "other", label: "Another document", title: () => "" }
  ];
  const SERVICE_METHODS = [
    "United States Mail, with adequate postage affixed",
    "electronic mail, by agreement of the parties",
    "the court's electronic filing and service system",
    "hand delivery",
    "overnight delivery service"
  ];
  const servedDocument = (label) => SERVED_DOCUMENTS.find(d => d.label === label || d.id === label) || SERVED_DOCUMENTS[0];

  /** "July 6, 2026" for an ISO day, or the text as typed */
  function longDate(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(value).trim());
    if (!m) return str(value).trim();
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  }

  const certificateOfService = {
    id: "certificate-of-service",
    phase: "discovery",
    title: "Certificate of Service",
    description: "Filed with the clerk in place of discovery, responses or a production that are served but not filed (USCR 5.2). Records the service date on the requests it covers.",
    format: "filing",
    certificateOfService: false,
    needs: ["caseNumber"],
    inputs: [
      { id: "served", label: "What was served", type: "select", options: SERVED_DOCUMENTS.map(d => d.label) },
      { id: "documentTitle", label: "Title of what was served", hint: "default: from the choice above, e.g. Plaintiff's Interrogatories to Defendant" },
      { id: "batesRange", label: "Bates range (for a production)", hint: "e.g. PLTF-000001 through PLTF-000240" },
      { id: "servedOn", label: "Date served", type: "date", default: "today" },
      { id: "method", label: "Served by", type: "select", options: SERVICE_METHODS },
      { id: "recipients", label: "Served on (name and address)", multiline: true, hint: "default: the case's Serve documents on name and address" }
    ],
    ai: null,
    docTitle: () => "CERTIFICATE OF SERVICE",
    sections: [
      {
        id: "certificate", heading: "",
        build: (c) => {
          const doc = servedDocument(c.inputs.served);
          const active = str(c.ctx.activeRole) || "Plaintiff", opposing = str(c.ctx.opposingRole) || "Defendant";
          const title = str(c.inputs.documentTitle) || doc.title(active, opposing);
          const bates = str(c.inputs.batesRange);
          const what = `${title ? `<strong>${c.esc(title)}</strong>` : c.bracket("title of the document served")}${bates ? `, Bates numbered ${c.esc(bates)},` : doc.id === "production" ? `, Bates numbered ${c.bracket("Bates range")},` : ""}`;
          const typed = c.lines(c.inputs.recipients);
          const recipients = typed.length ? typed
            : [str(c.ctx.info?.serveOnName) || str(c.ctx.opposingParty) || "[Name]", ...(c.lines(c.ctx.info?.serveOnAddress).length ? c.lines(c.ctx.info?.serveOnAddress) : ["[Address]", "[City, State ZIP]"])];
          const rule = c.georgia ? ` Under Uniform Superior Court Rule 5.2, the ${doc.id === "production" || doc.id === "privilege-log" ? "documents" : "discovery"} served ${doc.id === "production" ? "have" : "has"} not been filed with the Court; this certificate is filed in ${doc.id === "production" ? "their" : "its"} place.` : "";
          return c.w.p(`I hereby certify that on ${c.val(longDate(c.inputs.servedOn), "date served")}, I served a true and correct copy of ${what} upon ${c.esc(opposing)} by ${c.esc(c.inputs.method || SERVICE_METHODS[0])}, addressed as follows:`)
            + `<div style="margin: 12pt 0 18pt 72pt; line-height: 1.4;">${recipients.map((l, i) => i ? escapeHtml(l) : `<strong>${escapeHtml(l)}</strong>`).join("<br>")}</div>`
            + (rule ? c.w.p(rule.trim()) : "");
        }
      }
    ]
  };

  /** The case list a certificate's service date belongs on, or "" when it covers responses, a production or a log */
  function serviceList(inputs) {
    return servedDocument(inputs && inputs.served).list || "";
  }

  const discoveryExisting = [
    { id: "requests-for-admission", title: "Requests for Admission", handler: "generateRequestForAdmissions", description: "Matters of fact for the other side to admit or deny." },
    { id: "interrogatories", title: "Interrogatories", handler: "generateInterrogatories", description: "Written questions the other side must answer under oath." },
    { id: "requests-for-production", title: "Requests for Production", handler: "generateRequestForDocuments", description: "Documents and items the other side must produce." },
    { id: "good-faith-letter", title: "Good Faith Letter (USCR 6.4)", handler: "generateGoodFaithLetter", description: "Conferral letter about overdue discovery responses." }
  ].map(t => ({ ...t, phase: "discovery", format: "existing", needs: [], inputs: [], ai: null, sections: [] }));

  // Default (issue #454): generate-court-document.js puts DefaultJudgment.draftData(caseData) in data.defaultJudgment
  const dfMoney = cents => `$${(Math.abs(Number(cents) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const dfServiceLines = (c) => {
    const d = c.data.defaultJudgment || {};
    const list = d.served || [];
    if (!list.length) return [`${c.val(c.ctx.opposingParty, c.ctx.opposingRole)} was served with the Summons and Complaint on ${c.bracket("date of service")}.`];
    return list.map(s => `${c.esc(s.party)} was served with the Summons and Complaint on ${c.esc(s.onText)}${s.proof ? `, as shown by the return of service (${c.esc(s.proof)})` : `, as shown by the return of service ${c.bracket("filed on date / attached as Exhibit")}`}.`);
  };
  const dfDeadline = (c) => {
    const d = c.data.defaultJudgment || {};
    return `The time to answer expired on ${d.dueText ? c.esc(d.dueText) : c.bracket("date the answer was due")}, and no answer or other responsive pleading has been filed or served.`;
  };
  const dfMilitary = (c) => `${c.bracket("Based on a search of the Department of Defense SCRA website on (date), a copy attached,")} ${c.val(c.ctx.opposingParty, c.ctx.opposingRole)} is not in military service. ${c.val(c.ctx.opposingParty, c.ctx.opposingRole)} is not a minor or an incompetent person ${c.bracket("confirm")}.`;
  const requestForEntryOfDefault = {
    id: "request-for-entry-of-default",
    phase: "pleadings",
    title: "Request for Entry of Default",
    description: "Asks the clerk to enter the other side's default after they missed the answer deadline, from the service log and the deadline.",
    format: "filing",
    certificateOfService: true,
    needs: ["caseNumber"],
    inputs: [],
    ai: null,
    docTitle: (ctx) => `${(ctx.activeRole || "Plaintiff").toUpperCase()}'S REQUEST FOR ENTRY OF DEFAULT`,
    intro: (c) => c.w.p(`${c.val(c.ctx.activeParty, c.ctx.activeRole)} asks the Clerk to enter the default of ${c.val(c.ctx.opposingParty, c.ctx.opposingRole)}${(c.data.defaultJudgment || {}).entryCite ? ` under ${c.esc(c.data.defaultJudgment.entryCite)}` : ""}, and states:`),
    sections: [
      { id: "facts", heading: "", build: (c) => [...dfServiceLines(c), dfDeadline(c), dfMilitary(c)].map(t => c.w.numbered(t)).join("") }
    ]
  };
  const motionForDefaultJudgment = {
    id: "motion-for-default-judgment",
    phase: "pleadings",
    title: "Motion for Default Judgment",
    description: "Asks for judgment against a party in default, with the service, the missed deadline and a damages summary from the damages calculator.",
    format: "filing",
    certificateOfService: true,
    needs: ["caseNumber"],
    inputs: [],
    ai: null,
    docTitle: (ctx) => `${(ctx.activeRole || "Plaintiff").toUpperCase()}'S MOTION FOR DEFAULT JUDGMENT`,
    intro: (c) => c.w.p(`${c.val(c.ctx.activeParty, c.ctx.activeRole)} moves for judgment by default against ${c.val(c.ctx.opposingParty, c.ctx.opposingRole)}${(c.data.defaultJudgment || {}).judgmentCite ? ` under ${c.esc(c.data.defaultJudgment.judgmentCite)}` : ""}, and states:`),
    sections: [
      {
        id: "facts", heading: "",
        build: (c) => {
          const d = c.data.defaultJudgment || {};
          const lines = [...dfServiceLines(c), dfDeadline(c)];
          lines.push(d.automatic ? `Under ${c.esc(d.entryCite)}, the case went into default when the answer was not filed, and the time to open the default as a matter of right has passed.` : `The Clerk entered the default of ${c.val(c.ctx.opposingParty, c.ctx.opposingRole)} on ${c.bracket("date default was entered")}.`);
          lines.push(dfMilitary(c));
          return lines.map(t => c.w.numbered(t)).join("");
        }
      },
      {
        id: "damages", heading: "Damages",
        build: (c) => {
          const d = (c.data.defaultJudgment || {}).damages;
          if (!d) return c.w.p(`${c.bracket("the amount claimed, how it is computed, and the documents that support it")}`);
          return c.w.p(`${c.val(c.ctx.activeParty, c.ctx.activeRole)} is owed the following, supported by the exhibits cited:`)
            + d.lines.map(l => c.w.numbered(`${c.esc(l.category)}: ${c.esc(l.description)}, ${dfMoney(l.amount)}${l.cite ? ` (${c.esc(l.cite)})` : ""}.`)).join("")
            + c.w.p(`Total: ${dfMoney(d.principal)}${d.interest ? `, plus prejudgment interest of ${dfMoney(d.interest)}, for ${dfMoney(d.total)}` : ""}. Any amount that is not a sum certain will be proved at a hearing if the Court requires one.`);
        }
      },
      {
        id: "relief", heading: "Relief requested",
        build: (c) => c.w.p(`${c.val(c.ctx.activeParty, c.ctx.activeRole)} asks the Court to enter judgment by default against ${c.val(c.ctx.opposingParty, c.ctx.opposingRole)}${(c.data.defaultJudgment || {}).damages ? ` in the amount of ${dfMoney(c.data.defaultJudgment.damages.total)}` : ""}, plus court costs, and any further relief the Court finds just.`)
  // Initial disclosures (issue #457): built from People, the exhibits, the damages calculator and the insurance the
  // person types. generate-court-document.js puts InitialDisclosures.build(caseData) in data.disclosures.
  const disclosureMoney = cents => `$${(Math.abs(Number(cents) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const initialDisclosures = {
    id: "initial-disclosures",
    phase: "discovery",
    title: "Initial Disclosures",
    description: "People with information, documents by category, a damages computation and insurance, drafted from the case. Later additions raise a reminder to supplement.",
    format: "filing",
    certificateOfService: true,
    needs: ["caseNumber"],
    inputs: [
      { id: "insurance", label: "Insurance that may cover a judgment (company, policy number, limits)", multiline: true, prefill: "disclosures.insurance", hint: "Leave blank if none; it's kept with the case for next time" }
    ],
    ai: null,
    docTitle: (ctx) => `${(ctx.activeRole || "Plaintiff").toUpperCase()}'S INITIAL DISCLOSURES`,
    intro: (c) => c.w.p(`${c.val(c.ctx.activeParty, c.ctx.activeRole)} makes the following initial disclosures${c.federal ? " under Fed. R. Civ. P. 26(a)(1)" : ` under ${c.bracket("the court's rule requiring initial disclosures")}`}. These disclosures are based on the information reasonably available at this time and will be supplemented as required.`),
    sections: [
      {
        id: "people", heading: "A. Individuals Likely to Have Discoverable Information",
        build: (c) => {
          const list = (c.data.disclosures && c.data.disclosures.people) || [];
          if (!list.length) return c.w.p(c.bracket("name, address and telephone number of each individual likely to have discoverable information, and the subjects of that information"));
          return list.map(p => c.w.numbered(`<strong>${c.esc(p.name)}</strong>${p.organization ? `, ${c.esc(p.organization)}` : ""} (${c.esc(p.role.toLowerCase())}). Contact: ${p.contact ? c.esc(p.contact) : c.bracket("address and telephone number")}. Subjects: ${p.subjects ? c.esc(p.subjects) : c.bracket("subjects of the information")}.`)).join("");
        }
      },
      {
        id: "documents", heading: "B. Documents, Electronically Stored Information and Tangible Things",
        build: (c) => {
          const list = (c.data.disclosures && c.data.disclosures.documents) || [];
          const where = `in the possession, custody or control of ${c.val(c.ctx.activeParty, c.ctx.activeRole)}, which may be used to support its claims or defenses, by category`;
          if (!list.length) return c.w.p(`The following documents are ${where}: ${c.bracket("description by category and location")}.`);
          return c.w.p(`The following documents are ${where}. Copies are available for inspection or will be produced on request.`)
            + list.map(d => c.w.numbered(`<strong>${c.esc(d.category)}</strong> (${d.count} ${d.count === 1 ? "item" : "items"}${d.bates ? `, Bates ${c.esc(d.bates)}` : ""}): ${c.esc(d.items.slice(0, 12).join("; "))}${d.items.length > 12 ? `; and ${d.items.length - 12} more` : ""}.`)).join("");
        }
      },
      {
        id: "damages", heading: "C. Computation of Damages",
        build: (c) => {
          const d = c.data.disclosures && c.data.disclosures.damages;
          if (!d) return c.w.p(`${c.bracket("each category of damages claimed, the computation of each, and the documents on which each computation is based")}.`);
          return c.w.p(`${c.val(c.ctx.activeParty, c.ctx.activeRole)} computes its damages as follows, based on the documents cited for each item:`)
            + d.byCategory.map(cat => c.w.numbered(`<strong>${c.esc(cat.category)}</strong>: ${disclosureMoney(cat.amount)}. ${c.esc(d.lines.filter(l => l.category === cat.category).map(l => `${l.description}${l.date ? ` (${l.date})` : ""}, ${disclosureMoney(l.amount)}${l.cite ? `, see ${l.cite}` : ""}`).join("; "))}.`)).join("")
            + c.w.p(`Total: ${disclosureMoney(d.principal)}${d.interest ? `, plus prejudgment interest of ${disclosureMoney(d.interest)} to date, for ${disclosureMoney(d.total)}` : ""}. ${c.val(c.ctx.activeParty, c.ctx.activeRole)} reserves the right to supplement this computation.`);
        }
      },
      {
        id: "insurance", heading: "D. Insurance Agreements",
        build: (c) => {
          const text = str(c.inputs.insurance) || str(c.data.disclosures && c.data.disclosures.insurance);
          return c.w.p(text ? c.esc(text) : `${c.val(c.ctx.activeParty, c.ctx.activeRole)} is not aware of any insurance agreement under which an insurance business may be liable to satisfy all or part of a possible judgment in this action, or to indemnify or reimburse payments made to satisfy the judgment.`);
        }
      }
    ]
  };

  const TEMPLATES = [retainer, litigationHold, preservationLetter, caseEvaluation, complaint, answer, summonsRequest, proofOfService, requestForEntryOfDefault, motionForDefaultJudgment, motionToDismiss, ...discoveryExisting, certificateOfService];
  const TEMPLATES = [retainer, litigationHold, preservationLetter, caseEvaluation, complaint, answer, summonsRequest, proofOfService, motionToDismiss, ...discoveryExisting, initialDisclosures, certificateOfService];

  const list = () => TEMPLATES.slice();

  /**
   * Adds a template from a plugin (issue #314): the same shape as the built-in ones (id, phase, title, description,
   * format, needs, inputs, docTitle, sections with build(c)). Returns { template } or { error }.
   */
  function addTemplate(def, { plugin = "" } = {}) {
    const id = str(def && def.id);
    if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(id)) return { error: "A template id is lowercase letters, numbers and dashes." };
    if (TEMPLATES.some(t => t.id === id)) return { error: `There's already a template ${id}.` };
    if (!PHASES.some(p => p.id === def.phase)) return { error: `phase must be one of ${PHASES.map(p => p.id).join(", ")}.` };
    if (!["letter", "agreement", "filing"].includes(def.format)) return { error: "format must be letter, agreement or filing." };
    if (!str(def.title)) return { error: "A template needs a title." };
    if (!Array.isArray(def.sections) || !def.sections.length || def.sections.some(s => !s || !s.id || typeof s.build !== "function")) return { error: "sections must each have an id and build(c)." };
    const template = { needs: [], inputs: [], ai: null, description: "", ...def, plugin: str(plugin) };
    if (typeof template.docTitle !== "function") { const t = str(def.title).toUpperCase(); template.docTitle = () => t; }
    TEMPLATES.push(template);
    return { template };
  }
  const get = (id) => TEMPLATES.find(t => t.id === id) || null;

  /** [{ phase, templates }] in phase order, skipping phases with no templates */
  function byPhase() {
    return PHASES.map(phase => ({ phase, templates: TEMPLATES.filter(t => t.phase === phase.id) })).filter(group => group.templates.length);
  }

  // --- Rendering -----------------------------------------------------------------------------------

  const FONT = "font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000;";

  function headingHtml(section, format) {
    if (!section.heading) return "";
    const style = format === "filing"
      ? "font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase; page-break-after: avoid;"
      : "font-weight: bold; margin-top: 14pt; page-break-after: avoid;";
    return `<div style="${style}">${escapeHtml(section.heading)}</div>`;
  }

  /** AI text as plain paragraphs (escaped), one per line */
  function aiParagraphs(c, text) {
    return lines(text).map(line => c.w.p(escapeHtml(line))).join("");
  }

  /** The document title for the caption and the title block */
  function documentTitle(template, ctx) {
    return typeof template.docTitle === "function" ? template.docTitle(ctx) : template.title.toUpperCase();
  }

  function render(template, ctx, data, chrome) {
    if (!template || template.format === "existing") throw new Error("This document is generated by its own function.");
    const c = makeContext(ctx, data, chrome);
    c.w = makeWriter(template.format);
    const title = documentTitle(template, ctx);
    const aiText = c.data.ai || {};

    const body = template.sections.map(section => {
      const override = section.ai && str(aiText[section.id]);
      const inner = override
        ? (section.heading ? "" : `<div style="font-weight: bold; margin-top: 12pt;">D. Argument</div>`) + aiParagraphs(c, override)
        : section.build(c);
      const page = section.pageBreakBefore ? `<div style="page-break-before: always;"></div>` : "";
      return `${page}<div data-section="${escapeHtml(section.id)}">${headingHtml(section, template.format)}${inner}</div>`;
    }).join("");

    const paperAttr = c.data.pleadingPaper && template.format === "filing" ? ` data-pleading-paper="28"` : "";
    const wrapper = (inner, lineHeight) => `<div data-template="${escapeHtml(template.id)}"${paperAttr} style="${FONT} line-height: ${lineHeight}; padding: 20px;">${inner}</div>`;

    if (template.format === "filing") {
      const intro = template.intro ? template.intro(c) : "";
      return wrapper(`
        ${chrome.courtHeader(ctx)}
        ${chrome.caption(ctx, title)}
        ${chrome.titleBlock(title)}
        ${intro}${body}
        ${template.signatureBlock === false ? "" : chrome.signatureBlock(ctx)}
        ${template.certificateOfService ? chrome.certificateOfService(ctx, title) : ""}`, "2.0");
    }

    if (template.format === "agreement") {
      return wrapper(`${chrome.titleBlock(title)}${template.intro ? template.intro(c) : ""}${body}`, "1.5");
    }

    if (template.format === "memo") {
      return wrapper(`${chrome.titleBlock(title)}${body}`, "1.5");
    }

    // letter
    return wrapper(`${template.id === "litigation-hold" ? chrome.titleBlock(title) : ""}${body}`, "1.5");
  }

  // --- AI drafting ---------------------------------------------------------------------------------

  /**
   * The request for drafting a template's narrative sections, or null when the template has no AI instruction.
   * data.caseSummary is the trimmed case (counts, facts, exhibits) the browser prepares.
   */
  function aiRequest(template, ctx, data) {
    if (!template?.ai) return null;
    const sections = template.ai.sections;
    const properties = Object.fromEntries(sections.map(id => [id, { type: "string", description: `Text for the "${id}" section, one paragraph per line.` }]));
    const payload = {
      document: template.title,
      court: [ctx.info?.courtType, ctx.countyName ? `${ctx.countyName} County` : ""].filter(Boolean).join(", "),
      jurisdiction: isFederal(ctx) ? "Federal" : (str(ctx?.jurisdiction?.name) || "Georgia"),
      ourSide: ctx.activeRole,
      ourParty: ctx.activeParty,
      otherSide: ctx.opposingRole,
      otherParty: ctx.opposingParty,
      counts: (data?.counts || []).map(n => ({ title: n.title, allegations: n.description })),
      facts: data?.facts || [],
      userInputs: data?.inputs || {}
    };
    return {
      messages: [
        { role: "system", content: `${template.ai.instruction}\nReturn JSON with exactly these keys: ${sections.join(", ")}.` },
        { role: "user", content: JSON.stringify(payload, null, 2) }
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "draft_document_sections", strict: true, schema: { type: "object", properties, required: sections, additionalProperties: false } }
      }
    };
  }

  /** The model's reply cut down to the sections the template allows, as trimmed text of a sensible length */
  function parseAiResult(template, result) {
    const out = {};
    if (!template?.ai || !result || typeof result !== "object") return out;
    for (const id of template.ai.sections) {
      const text = str(result[id]).slice(0, MAX_AI_SECTION_CHARS);
      if (text) out[id] = text;
    }
    return out;
  }

  return {
    PHASES, TEMPLATES, REQUIREMENTS, FEE_ARRANGEMENTS,
    list, get, addTemplate, byPhase, render, missingFields, aiRequest, parseAiResult, documentTitle, isFederal, rules,
    SERVED_DOCUMENTS, SERVICE_METHODS, serviceList, longDate
  };
});
