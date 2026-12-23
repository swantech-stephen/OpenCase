// Sued over a debt (#775). Many people are sued by a debt buyer over an old credit card or loan. This keeps the facts
// of the debt and checks the three things such cases usually turn on: can the plaintiff show it owns this account
// (standing), was the suit filed in time (the state's time limit, counted from the last payment), and is the amount
// itemized and supported. It drafts a dispute (validation) letter and discovery requests for the chain of ownership,
// and lists defenses and a federal Fair Debt Collection Practices Act (FDCPA) window to check, without saying one
// applies. Kept as:
//
//   caseData.debtCase = { originalCreditor, plaintiff, buyer, account (last 4), kind: card|written|oral|open|note,
//                         claimed, principal, interest, fees (cents), lastPaymentOn, chargeOffOn, firstNoticeOn,
//                         disputeSentOn, suedOn, papers: { [paper]: true } }
//
// Pure logic with no DOM code, shared by the browser (window.DebtDefense) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DebtDefense = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const addYears = (d, n) => { const [y, m, day] = d.split("-").map(Number); const t = new Date(Date.UTC(y + n, m - 1, day)); if (t.getUTCDate() !== day) t.setUTCDate(0); return t.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };

  const KINDS = { card: "Credit card", written: "Loan or other signed contract", note: "Promissory note", open: "Store or open account", oral: "Oral agreement" };
  const DISPUTE_DAYS = 30, FDCPA_YEARS = 1;

  // The papers that usually show a debt buyer owns the account, and that the balance is right
  const PAPERS = {
    billOfSale: "Bill of sale from the original creditor",
    assignmentListsAccount: "Assignment or schedule that lists this account",
    eachTransfer: "A bill of sale and assignment for each later sale",
    agreement: "The signed agreement or card terms in effect",
    statements: "Account statements showing how the balance was reached",
    chargeOff: "Charge-off statement (the last statement)",
    affidavit: "Affidavit from someone who knows the original creditor's records"
  };

  // Time limits the app knows, in years: [shortest, longest] for each kind of debt. Courts differ on which applies to
  // a credit card (an open account or a written contract), so a range is shown. Always check the state's current law.
  const LIMITS = {
    GA: { cite: "O.C.G.A. §§ 9-3-24, 9-3-25", written: [6, 6], note: [6, 6], open: [4, 4], oral: [4, 4], card: [4, 6] },
    FL: { cite: "Fla. Stat. § 95.11", written: [5, 5], note: [5, 5], open: [4, 4], oral: [4, 4], card: [4, 5] },
    AL: { cite: "Ala. Code §§ 6-2-34, 6-2-37", written: [6, 6], note: [6, 6], open: [3, 3], oral: [6, 6], card: [3, 6] },
    SC: { cite: "S.C. Code § 15-3-530", written: [3, 3], note: [3, 3], open: [3, 3], oral: [3, 3], card: [3, 3] },
    TN: { cite: "Tenn. Code § 28-3-109", written: [6, 6], note: [6, 6], open: [6, 6], oral: [6, 6], card: [6, 6] },
    CA: { cite: "Cal. Code Civ. Proc. §§ 337, 339", written: [4, 4], note: [4, 4], open: [4, 4], oral: [2, 2], card: [4, 4] },
    NC: { cite: "N.C. Gen. Stat. § 1-52", written: [3, 3], note: [3, 3], open: [3, 3], oral: [3, 3], card: [3, 3] },
    VA: { cite: "Va. Code § 8.01-246", written: [5, 5], note: [5, 5], open: [3, 3], oral: [3, 3], card: [3, 5] },
    TX: { cite: "Tex. Civ. Prac. & Rem. Code § 16.004", written: [4, 4], note: [4, 4], open: [4, 4], oral: [4, 4], card: [4, 4] }
  };

  function state(caseData) {
    const d = caseData.debtCase && typeof caseData.debtCase === "object" && !Array.isArray(caseData.debtCase) ? caseData.debtCase : {};
    if (!d.papers || typeof d.papers !== "object") d.papers = {};
    caseData.debtCase = d;
    return d;
  }
  const read = caseData => { const d = (caseData && caseData.debtCase) || {}; return { ...d, papers: d.papers || {} }; };

  /** Changes fields. Returns { state } or { error }. */
  function set(caseData, fields = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const d = state(caseData);
    for (const k of ["originalCreditor", "plaintiff"]) if (k in fields) d[k] = str(fields[k]).slice(0, 200);
    if ("account" in fields) { const digits = str(fields.account).replace(/\D/g, ""); d.account = digits.slice(-4); }
    if ("buyer" in fields) d.buyer = fields.buyer === true || fields.buyer === "true" || fields.buyer === "on";
    if ("kind" in fields) { if (fields.kind && !(fields.kind in KINDS)) return { error: `Kind is one of ${Object.keys(KINDS).join(", ")}.` }; d.kind = str(fields.kind); }
    for (const k of ["claimed", "principal", "interest", "fees"]) {
      if (!(k in fields)) continue;
      const c = cents(fields[k]);
      if (Number.isNaN(c) || c < 0) return { error: `${k} must be an amount like 1234.56.` };
      d[k] = c;
    }
    for (const k of ["lastPaymentOn", "chargeOffOn", "firstNoticeOn", "disputeSentOn", "suedOn"]) {
      if (!(k in fields)) continue;
      const v = str(fields[k]);
      if (v && !ISO.test(v)) return { error: `${k} must be a date (YYYY-MM-DD).` };
      d[k] = v;
    }
    if (fields.papers && typeof fields.papers === "object") {
      for (const [k, v] of Object.entries(fields.papers)) {
        if (!(k in PAPERS)) return { error: `Unknown paper ${k}.` };
        d.papers[k] = v === true || v === "true" || v === "on";
      }
    }
    return { state: d };
  }

  /** Standing: { have: [label], missing: [label] }. A sale only matters when the plaintiff isn't the original creditor. */
  function standing(caseData) {
    const d = read(caseData);
    const keys = Object.keys(PAPERS).filter(k => d.buyer || !["billOfSale", "assignmentListsAccount", "eachTransfer"].includes(k));
    return { have: keys.filter(k => d.papers[k]).map(k => PAPERS[k]), missing: keys.filter(k => !d.papers[k]).map(k => PAPERS[k]) };
  }

  /**
   * The time limit for this case: { known, years: [min, max], cite, from, earliest, latest, verdict } where verdict is
   * "late" (filed after the longest limit), "maybe" (between them), "in-time", or "" when a date is missing.
   */
  function timeLimit(caseData, { law = "" } = {}) {
    const d = read(caseData), L = LIMITS[str(law).toUpperCase()];
    const from = ISO.test(str(d.lastPaymentOn)) ? d.lastPaymentOn : ISO.test(str(d.chargeOffOn)) ? d.chargeOffOn : "";
    if (!L) return { known: false, years: null, cite: "", from, earliest: "", latest: "", verdict: "" };
    const years = L[d.kind in KINDS ? d.kind : "card"];
    const earliest = from ? addYears(from, years[0]) : "", latest = from ? addYears(from, years[1]) : "";
    const sued = ISO.test(str(d.suedOn)) ? d.suedOn : "";
    const verdict = !from || !sued ? "" : sued > latest ? "late" : sued > earliest ? "maybe" : "in-time";
    return { known: true, years, cite: L.cite, from, earliest, latest, verdict };
  }

  /** The amount: { claimed, itemized, parts, matches } */
  function amount(caseData) {
    const d = read(caseData);
    const parts = (d.principal || 0) + (d.interest || 0) + (d.fees || 0);
    return { claimed: d.claimed || 0, principal: d.principal || 0, interest: d.interest || 0, fees: d.fees || 0, itemized: parts > 0, parts, matches: !parts || !d.claimed || parts === d.claimed };
  }

  /** Defenses to consider raising in the answer, each with why it's listed */
  function defenses(caseData, { law = "" } = {}) {
    const d = read(caseData), t = timeLimit(caseData, { law }), s = standing(caseData), a = amount(caseData), out = [];
    if (t.verdict === "late" || t.verdict === "maybe") out.push({ name: "Statute of limitations", why: t.verdict === "late" ? "The suit appears to be filed after the time limit." : "The suit may be filed after the time limit, depending on which applies." });
    if (d.buyer && s.missing.length) out.push({ name: "Lack of standing (they haven't shown they own this account)", why: `Missing: ${s.missing.join("; ")}.` });
    if (a.claimed && (!a.itemized || !a.matches)) out.push({ name: "The amount isn't shown or doesn't add up", why: !a.itemized ? "The claim isn't broken into principal, interest and fees." : `The parts add to ${money(a.parts)}, not ${money(a.claimed)}.` });
    if (d.buyer && (a.interest || a.fees)) out.push({ name: "Interest and fees not allowed by the agreement", why: "A debt buyer can usually charge only what the original agreement allowed; ask for it." });
    return out;
  }

  function checklist(caseData, { law = "" } = {}) {
    const d = read(caseData), t = timeLimit(caseData, { law });
    return [
      { text: "Who sued, the original creditor and the last 4 of the account", done: !!(d.plaintiff && d.originalCreditor && d.account) },
      { text: "Last payment date (or charge-off date)", done: !!t.from },
      { text: "Date the suit was filed", done: ISO.test(str(d.suedOn)) },
      { text: "Amount claimed, split into principal, interest and fees", done: amount(caseData).itemized },
      { text: "Papers they attached or produced checked off", done: Object.values(d.papers).some(Boolean) },
      { text: "Written dispute sent", done: !!d.disputeSentOn },
      { text: "Answer filed on time with the defenses that fit", done: false }
    ];
  }

  function warnings(caseData, { law = "", today = todayIso() } = {}) {
    const d = read(caseData), t = timeLimit(caseData, { law }), out = [];
    out.push("Don't ignore the suit: if you don't answer by the deadline, they can get a default judgment and garnish wages or bank accounts.");
    if (!t.known) out.push("The app doesn't have this court's time limits for debts. Check your state's law for the kind of debt and when it starts to run.");
    else if (t.verdict === "late") out.push(`Filed ${longDate(d.suedOn)}, after the longest time limit shown (${t.years[1]} years from ${longDate(t.from)}, ${t.cite}). A time limit usually has to be raised in your answer or it can be lost.`);
    else if (t.verdict === "maybe") out.push(`Filed ${longDate(d.suedOn)}, between ${longDate(t.earliest)} and ${longDate(t.latest)}: whether it's in time depends on which limit applies to this debt (${t.cite}).`);
    if (t.known) out.push(`Time limits shown are what the app knows and can change. In many states a payment or a written promise to pay can restart the time limit, so think before paying anything on an old debt.${str(law).toUpperCase() === "TX" ? " In Texas a payment doesn't restart it for a debt buyer (Tex. Fin. Code § 392.307)." : ""}`);
    if (ISO.test(str(d.firstNoticeOn)) && !d.disputeSentOn) {
      const by = addDays(d.firstNoticeOn, DISPUTE_DAYS);
      out.push(by >= today ? `Dispute in writing by ${longDate(by)} (${DISPUTE_DAYS} days after their first notice): a debt collector then has to stop collecting until it verifies the debt (15 U.S.C. § 1692g(b)).` : `The ${DISPUTE_DAYS}-day window after their first notice has passed, but you can still dispute in writing.`);
    }
    if (d.buyer) out.push(`If a debt collector broke the federal Fair Debt Collection Practices Act (for example, by suing on a time-barred debt or asking for amounts not owed), a claim generally must be brought within ${FDCPA_YEARS} year of the violation (15 U.S.C. § 1692k(d)). Whether one applies depends on the facts.`);
    return out;
  }

  /** The dispute (validation) letter body */
  function disputeHtml(caseData, { name = "", date = todayIso() } = {}) {
    const d = read(caseData), p = s => `<p>${s}</p>`;
    return [
      p(esc(longDate(date))),
      p(`To: ${esc(d.plaintiff || "[collector]")}`),
      p(`Re: Account ending in ${esc(d.account || "[last 4]")}${d.originalCreditor ? `, original creditor ${esc(d.originalCreditor)}` : ""}`),
      p("I dispute this debt. Under 15 U.S.C. § 1692g(b), please stop collection until you send verification of it, including:"),
      `<ol>${["the name of the original creditor and the account number;", "the amount owed at charge-off and an itemization of all interest, fees and payments since;", "the agreement that allows each charge;", "proof that you own this account: each bill of sale and assignment from the original creditor to you that identifies this account;", "your license to collect debts in this state, if one is required."].map(x => `<li>${esc(x)}</li>`).join("")}</ol>`,
      p("This letter is not an acknowledgment that I owe this debt or a promise to pay it. Please communicate with me only in writing."),
      p(`${esc(name || "[your name]")}`)
    ].join("");
  }

  /** Requests for production about the account */
  function requestsHtml(caseData) {
    const d = read(caseData), acct = d.account ? `the account ending in ${esc(d.account)}` : "the account sued on";
    const items = [
      `Every bill of sale, assignment, purchase agreement and schedule or data file by which ${acct} was transferred from the original creditor to Plaintiff, including each intermediate transfer.`,
      `The portion of any schedule or data file showing ${acct}, with the balance and the date it was transferred.`,
      `The agreement and terms governing ${acct} in effect at the time of each charge Plaintiff seeks to recover, and any change-in-terms notices.`,
      `All monthly statements for ${acct} from its opening (or the earliest available) through charge-off.`,
      `Documents showing each payment made on ${acct}, including the date of the last payment.`,
      `Documents showing how the amount claimed was calculated, separating principal, interest, fees and costs.`,
      `Documents showing Plaintiff's license or registration to collect debts in this state, if required.`,
      `All documents Plaintiff intends to use at trial to prove the amount owed or its ownership of ${acct}.`
    ];
    return `<p>Plaintiff is requested to produce the following documents:</p>${items.map((t, i) => `<p><strong>REQUEST NO. ${i + 1}:</strong> ${t}</p>`).join("")}`;
  }

  /** The defenses section for the user's answer, from the defenses that fit */
  function defensesHtml(caseData, { law = "" } = {}) {
    const d = read(caseData), t = timeLimit(caseData, { law }), list = defenses(caseData, { law });
    const acct = d.account ? `the account ending in ${esc(d.account)}` : "the account sued on";
    const text = {
      "Statute of limitations": `Plaintiff's claims are barred in whole or in part by the applicable statute of limitations${t.cite ? `, including ${esc(t.cite)}` : ""}. The last payment on ${acct} was made more than the applicable period before this action was filed.`,
      "Lack of standing (they haven't shown they own this account)": `Plaintiff lacks standing because it has not shown that it owns ${acct} or that ${acct} was validly assigned to it.`,
      "The amount isn't shown or doesn't add up": "Plaintiff has not stated or supported the amount claimed, and the amount claimed is not owed.",
      "Interest and fees not allowed by the agreement": "Plaintiff seeks interest, fees or charges not authorized by any agreement or by law."
    };
    if (!list.length) return "<p>[Fill in the facts of the debt to see which defenses may fit.]</p>";
    return `<p style="font-weight: bold;">AFFIRMATIVE DEFENSES</p>${list.map((x, i) => `<p><strong>${["FIRST", "SECOND", "THIRD", "FOURTH", "FIFTH"][i] || `${i + 1}.`} DEFENSE</strong></p><p>${text[x.name] || esc(x.name)}</p>`).join("")}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const d = read(caseData), out = [];
    if (ISO.test(str(d.firstNoticeOn)) && !d.disputeSentOn) {
      const by = addDays(d.firstNoticeOn, DISPUTE_DAYS);
      if (by >= today) out.push({ id: "debt-dispute", type: "filing", kind: "debt-dispute", title: "Dispute the debt in writing", due: by, rule: `${DISPUTE_DAYS} days after the collector's first notice (15 U.S.C. § 1692g)`,
        steps: ["Send the dispute letter by certified mail with a return receipt.", "Keep a copy."], servedOn: d.firstNoticeOn, method: "", count: 1, done: false });
    }
    return out;
  }

  return { KINDS, PAPERS, LIMITS, DISPUTE_DAYS, state, read, set, standing, timeLimit, amount, defenses, checklist, warnings, disputeHtml, requestsHtml, defensesHtml, deadlineEntries, money };
});
