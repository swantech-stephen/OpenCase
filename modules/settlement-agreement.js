// Settlement agreement (#523): writes a settlement agreement and release from plain terms, checks one the other
// side sent for terms that commonly hurt the party signing it, and gives the payment and dismissal dates for the
// End the case checklist (end-case.js). Pure logic shared by the browser and the tests; the window is in
// open-settlement-agreement.js.
//   caseData.settlement.agreement = { payer, payee, amount (cents), payBy, method, release, prejudice, whoFiles,
//     dismissDays, confidential, noAdmission, cureDays, lateRemedy, taxes, other }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SettlementAgreement = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => str(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const money = cents => `$${(Math.abs(Number(cents) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const parseAmount = v => {
    if (typeof v === "number") return Math.round(v);
    const m = /\d[\d,]*(?:\.\d{1,2})?/.exec(str(v).replace(/\s/g, ""));
    return m ? Math.round(Number(m[0].replace(/,/g, "")) * 100) : 0;
  };
  const addDays = (iso, n) => {
    if (!ISO.test(str(iso))) return "";
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + Number(n || 0));
    return d.toISOString().slice(0, 10);
  };
  const longDate = iso => ISO.test(str(iso)) ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";

  const RELEASES = {
    mutual: "Each side releases the other",
    payee: "Only the party being paid releases the payer",
    payer: "Only the payer releases the party being paid"
  };
  const REMEDIES = {
    judgment: "The party being paid may ask the court to enter judgment for the unpaid amount",
    reinstate: "The party being paid may reopen the case and go forward on the original claims",
    both: "The party being paid may choose either"
  };
  const DEFAULTS = { payer: "", payee: "", amount: 0, payBy: "", method: "certified check or wire transfer", release: "mutual",
    prejudice: "with", whoFiles: "plaintiff", dismissDays: 5, confidential: false, noAdmission: true, cureDays: 10,
    lateRemedy: "judgment", taxes: true, other: "" };

  function clean(t = {}) {
    const o = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) if (k in t && t[k] != null) o[k] = t[k];
    o.payer = str(o.payer); o.payee = str(o.payee); o.method = str(o.method) || DEFAULTS.method; o.other = str(o.other);
    o.amount = parseAmount(o.amount);
    o.payBy = ISO.test(str(o.payBy)) ? str(o.payBy) : "";
    if (!RELEASES[o.release]) o.release = "mutual";
    if (!REMEDIES[o.lateRemedy]) o.lateRemedy = "judgment";
    o.prejudice = o.prejudice === "without" ? "without" : "with";
    o.whoFiles = o.whoFiles === "defendant" ? "defendant" : o.whoFiles === "both" ? "both" : "plaintiff";
    o.dismissDays = Math.max(0, Math.min(90, Math.round(Number(o.dismissDays) || 0)));
    o.cureDays = Math.max(0, Math.min(90, Math.round(Number(o.cureDays) || 0)));
    for (const k of ["confidential", "noAdmission", "taxes"]) o[k] = !!o[k] && o[k] !== "false";
    return o;
  }

  function state(caseData) {
    if (!caseData.settlement || typeof caseData.settlement !== "object" || Array.isArray(caseData.settlement)) caseData.settlement = {};
    return caseData.settlement.agreement && typeof caseData.settlement.agreement === "object" ? clean(caseData.settlement.agreement) : null;
  }

  function save(caseData, terms) {
    state(caseData);
    caseData.settlement.agreement = clean(terms);
    return caseData.settlement.agreement;
  }

  /** What is missing before the agreement can be drafted */
  function problems(t) {
    const out = [];
    if (!t.payer || !t.payee) out.push("Name who pays and who is paid.");
    if (!t.amount) out.push("Enter the amount.");
    if (!t.payBy) out.push("Enter the date payment is due. An agreement with no payment date is hard to enforce.");
    return out;
  }

  /** The payment and dismissal dates for the close-out checklist */
  function closeOutDates(t) {
    t = clean(t);
    return { paymentDue: t.payBy, dismissalDue: t.payBy ? addDays(t.payBy, t.dismissDays) : "" };
  }

  /** Terms prefilled from the latest offer in the Settlement log ({ from, amount, terms }) */
  function fromOffer(offer, { us = "", them = "", ourRole = "plaintiff" } = {}) {
    if (!offer) return clean({});
    // The plaintiff is usually the one paid
    const weArePaid = ourRole !== "defendant";
    return clean({ amount: offer.amount, payee: weArePaid ? us : them, payer: weArePaid ? them : us, other: str(offer.terms) });
  }

  function bodyHtml(t, { plaintiff = "Plaintiff", defendant = "Defendant", caseName = "", caseNumber = "", court = "" } = {}) {
    t = clean(t);
    let n = 0;
    const sec = (title, text) => `<p><strong>${++n}. ${esc(title)}.</strong> ${text}</p>`;
    const payer = esc(t.payer || "the paying party"), payee = esc(t.payee || "the receiving party");
    const action = caseName ? `<em>${esc(caseName)}</em>${caseNumber ? `, Case No. ${esc(caseNumber)}` : ""}${court ? `, in the ${esc(court)}` : ""}` : "the lawsuit between the parties";
    const released = {
      mutual: `Once the Settlement Payment has been received and cleared, each party releases the other from all claims that were made, or could have been made based on the facts alleged, in the Action.`,
      payee: `Once the Settlement Payment has been received and cleared, ${payee} releases ${payer} from all claims that were made, or could have been made based on the facts alleged, in the Action.`,
      payer: `Once the Settlement Payment has been received and cleared, ${payer} releases ${payee} from all claims that were made, or could have been made based on the facts alleged, in the Action.`
    }[t.release];
    const filer = { plaintiff: esc(plaintiff), defendant: esc(defendant), both: "The parties jointly" }[t.whoFiles];
    const late = {
      judgment: `${payee} may ask the Court to enter judgment against ${payer} for the unpaid balance, plus court costs`,
      reinstate: `${payee} may ask the Court to reopen the Action and go forward on the original claims, and the release in this Agreement will not apply`,
      both: `${payee} may choose either to ask the Court to enter judgment against ${payer} for the unpaid balance, plus court costs, or to ask the Court to reopen the Action and go forward on the original claims, in which case the release in this Agreement will not apply`
    }[t.lateRemedy];
    return `<h2 style="text-align:center;">SETTLEMENT AGREEMENT AND RELEASE</h2>
      <p>This Settlement Agreement and Release (the "Agreement") is made between ${esc(plaintiff)} and ${esc(defendant)} (the "parties") to resolve ${action} (the "Action").</p>`
      + sec("Payment", `${payer} will pay ${payee} the total sum of ${money(t.amount)} (the "Settlement Payment") by ${esc(t.method)}, to be received no later than ${esc(longDate(t.payBy) || "the date stated here: ________")}.`)
      + sec("Release", `${released} This release covers only the matters in the Action. It does not cover any obligation created by this Agreement.`)
      + sec("Dismissal", `Within ${t.dismissDays} day${t.dismissDays === 1 ? "" : "s"} after the Settlement Payment has been received and cleared, ${filer} will file a dismissal of the Action ${t.prejudice} prejudice. Each party will bear its own attorney's fees and costs unless this Agreement says otherwise.`)
      + sec("Late or missed payment", `If the Settlement Payment is not received when due, ${payee} will give written notice, and ${payer} will have ${t.cureDays} day${t.cureDays === 1 ? "" : "s"} after the notice to pay. If it is still not paid, ${late}.`)
      + (t.noAdmission ? sec("No admission", "This Agreement is a compromise of disputed claims. Nothing in it is an admission of liability or wrongdoing by any party.") : "")
      + (t.confidential ? sec("Confidentiality", "The parties will keep the amount of the Settlement Payment confidential, except as needed to enforce this Agreement, as required by law or court order, or in confidence to their own lawyers, tax advisers and immediate family.") : "")
      + (t.taxes ? sec("Taxes", "Each party is responsible for its own taxes, if any, arising from the Settlement Payment. No party makes any statement to the other about how the payment will be taxed.") : "")
      + (t.other ? sec("Other terms", esc(t.other)) : "")
      + sec("Entire agreement", "This Agreement is the whole agreement between the parties about the Action. It can be changed only in a writing signed by all parties. Each party has read it, has had the chance to consult a lawyer, and signs it voluntarily.")
      + sec("Counterparts", "This Agreement may be signed in counterparts and by electronic signature; each copy is an original.")
      + `<p style="margin-top:24pt;">________________________________ Date: ____________<br>${esc(plaintiff)}</p>
      <p style="margin-top:18pt;">________________________________ Date: ____________<br>${esc(defendant)}</p>`;
  }

  // Terms in an agreement the other side sent that commonly hurt the party signing. Each: id, label, why, test(text)
  const CHECKS = [
    { id: "broad-release", label: "Release broader than this case",
      why: "It releases claims beyond the ones in this lawsuit (\"any and all claims\", \"from the beginning of the world\", other matters). You could lose claims you didn't mean to settle.",
      test: s => /beginning of the world|any and all (claims|causes)[^.]{0,200}\b(whatsoever|of every kind|of any kind|whether or not related)|\bnot limited to (the )?(claims|matters) (in|asserted in) the (action|lawsuit|case)|including but not limited to[^.]{0,80}\bunrelated\b/i.test(s) },
    { id: "unknown-claims", label: "Waives claims you don't know about yet",
      why: "It releases unknown or unsuspected claims, or waives a statute like California Civil Code § 1542. If you later find out about another harm, it may already be released.",
      test: s => /\b(known (or|and) unknown|unknown claims|unsuspected|1542)\b/i.test(s) },
    { id: "release-before-payment", label: "Release takes effect before you are paid",
      why: "The release takes effect when the agreement is signed, not when payment clears. If they never pay, you may have released your claims anyway.",
      test: s => /\b(release|releases|released)[^.]{0,160}\b(effective|takes effect|shall be effective)[^.]{0,40}\b(upon|on|as of)\b[^.]{0,30}\b(execution|signing|signature|the effective date)\b/i.test(s)
        || (/\b(release|releases)\b/i.test(s) && !/\b(upon|after|following|on)\s+(receipt|clearance|payment|the clearing)\b|\bonce (the )?(settlement )?payment\b/i.test(s)) },
    { id: "no-payment-deadline", label: "No date for payment",
      why: "It says how much will be paid but not by when. Ask for a specific date or a number of days after signing.",
      test: s => /\b(pay|payment|sum of)\b/i.test(s) && !/\bwithin\s+(\w+\s+)?(\(\d+\)\s+)?(business |calendar )?days\b|\bno later than\b|\bon or before\b|\bby (January|February|March|April|May|June|July|August|September|October|November|December)\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/i.test(s) },
    { id: "confidentiality-penalty", label: "Money penalty for breaking confidentiality",
      why: "A breach of confidentiality costs a set amount (liquidated damages) or forfeits the payment. One careless remark could cost more than the settlement is worth.",
      test: s => /\bconfidential/i.test(s) && /\b(liquidated damages|forfeit|repay|return (the|all) (settlement|payment)|penalty of)\b/i.test(s) },
    { id: "indemnity", label: "You agree to indemnify them",
      why: "It makes you pay their costs if someone else (a lienholder, insurer or tax agency) makes a claim. Ask what claims they expect and whether this can be limited or removed.",
      test: s => /\b(indemnif\w*|hold\s+(\w+\s+){0,3}harmless)\b/i.test(s) },
    { id: "non-disparagement", label: "One-way non-disparagement",
      why: "It stops you from criticizing them but doesn't stop them from criticizing you. Ask that it apply to both sides, or remove it.",
      test: s => /\b(disparag\w*|negative (statements|comments|reviews))\b/i.test(s) && !/\b(mutual|each party|neither party|the parties (shall|will|agree) not)\b[^.]{0,60}\b(disparag|negative)/i.test(s) },
    { id: "no-dismissal", label: "Doesn't say how the case gets dismissed",
      why: "It doesn't say who files the dismissal, when, or whether it is with prejudice. Add that so the case actually closes on the terms you agreed.",
      test: s => !/\bdismiss/i.test(s) },
    { id: "fees-waiver", label: "You give up fees or costs the court could award",
      why: "Each side paying its own fees is common, but if you have a claim for fees or costs, make sure the amount accounts for it.",
      test: s => /\b(waives?|forgo|give up)[^.]{0,60}\b(attorney'?s'? fees|costs|sanctions)\b/i.test(s) }
  ];

  /** Flags for an agreement they sent: [{ id, label, why }] */
  function check(text) {
    const s = str(text).replace(/\s+/g, " ");
    if (s.length < 40) return [];
    return CHECKS.filter(c => c.test(s)).map(({ id, label, why }) => ({ id, label, why }));
  }

  return { DEFAULTS, RELEASES, REMEDIES, clean, state, save, problems, closeOutDates, fromOffer, bodyHtml, CHECKS, check, money, parseAmount };
});
