// Small claims (#519): the court's limit, what it does and doesn't allow, the statement of claim, ways to serve and
// the hearing kit. Pure logic, shared with Node tests; the window is open-small-claims.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SmallClaims = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const CHECK = "Limits change. Check the amount with the court's clerk or website before you file.";

  // Per state: the court, its limit in dollars, a source to check, and notes on what it allows.
  const LIMITS = {
    GA: { court: "Magistrate Court", limit: 15000, source: "https://georgiamagistratecouncil.com/", cite: "O.C.G.A. § 15-10-2",
      notes: ["You may bring a lawyer, but most people don't.", "No jury: the judge decides.", "The other side may file a counterclaim, which can be for more than the limit only if the case moves to a higher court."] },
    CA: { court: "Small Claims Court", limit: 12500, limitBusiness: 6250, source: "https://selfhelp.courts.ca.gov/small-claims", cite: "Cal. Code Civ. Proc. § 116.221",
      notes: ["Lawyers can't speak for either side at the hearing.", "Businesses and some others have a lower limit.", "Only the person who lost can appeal, and the appeal is a new trial."] },
    TX: { court: "Justice Court (small claims)", limit: 20000, source: "https://www.txcourts.gov/rules-forms/rules-standards/", cite: "Tex. R. Civ. P. 500.3",
      notes: ["Either side may ask for a jury.", "Discovery needs the judge's permission."] },
    FL: { court: "County Court (small claims)", limit: 8000, source: "https://www.flcourts.gov/Resources-Services/Court-Improvement/Self-Help-Information", cite: "Fla. Sm. Cl. R. 7.010",
      notes: ["There's a pretrial conference first; you must attend it.", "Mediation is common before the hearing."] },
    NY: { court: "Small Claims (NYC Civil Court)", limit: 10000, source: "https://www.nycourts.gov/courthelp/smallclaims/", cite: "N.Y. City Civ. Ct. Act § 1801",
      notes: ["Courts outside New York City have lower limits ($5,000 in many city courts, $3,000 in town and village courts).", "Many cases are heard by an arbitrator unless you ask for a judge."] }
  };

  const GENERAL = {
    allows: ["Asking for money owed to you, up to the limit", "Bringing papers, photos, texts and witnesses", "Telling your story in your own words"],
    usuallyNot: ["Claims over the limit (you may give up the extra to stay in small claims)", "Long discovery: depositions and many interrogatories", "Most orders to do something rather than pay"],
    general: "Small claims is built for people without lawyers: simple forms, a short hearing, and plain rules of evidence."
  };

  const SERVICE_METHODS = [
    { id: "certified", label: "Certified mail from the clerk", detail: "Many courts mail it for a fee. Keep the green card or tracking." },
    { id: "personal", label: "Sheriff or marshal", detail: "Pay the fee when you file; they deliver it and file proof." },
    { id: "process", label: "Private process server", detail: "Faster in some places; they sign an affidavit of service." },
    { id: "substitute", label: "Left at home with an adult who lives there", detail: "Allowed in many states; check yours." }
  ];

  const str = v => (v == null ? "" : String(v)).trim();
  const money = n => `$${(Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function state(caseData) {
    const info = (caseData.caseInfo = caseData.caseInfo && typeof caseData.caseInfo === "object" ? caseData.caseInfo : {});
    const s = info.smallClaims && typeof info.smallClaims === "object" ? info.smallClaims : {};
    return { on: Boolean(s.on), state: str(s.state || info.jurisdiction).toUpperCase(), limit: Number(s.limit) || 0, business: Boolean(s.business) };
  }

  function set(caseData, fields = {}) {
    const cur = state(caseData);
    const next = { ...cur };
    if ("on" in fields) next.on = Boolean(fields.on);
    if ("state" in fields) next.state = str(fields.state).toUpperCase();
    if ("limit" in fields) next.limit = Math.max(0, Number(fields.limit) || 0);
    if ("business" in fields) next.business = Boolean(fields.business);
    caseData.caseInfo.smallClaims = next;
    return next;
  }

  /** The limit that applies: one entered by hand wins over the table */
  function limitFor(st) {
    const row = LIMITS[st.state];
    if (st.limit) return { limit: st.limit, court: row?.court || "Small claims court", source: row?.source || "", cite: row?.cite || "", entered: true };
    if (!row) return null;
    return { limit: st.business && row.limitBusiness ? row.limitBusiness : row.limit, court: row.court, source: row.source, cite: row.cite, entered: false };
  }

  /** Is the claim within the limit? amount is what you're asking for. */
  function checkAmount(caseData, amount) {
    const st = state(caseData);
    const lim = limitFor(st);
    const amt = Math.max(0, Number(amount) || 0);
    if (!lim) return { ok: null, amount: amt, message: `Enter your court's small claims limit; it isn't listed for ${st.state || "this state"}. ${CHECK}` };
    if (amt > lim.limit) return { ok: false, amount: amt, limit: lim.limit, over: amt - lim.limit, court: lim.court, source: lim.source,
      message: `${money(amt)} is ${money(amt - lim.limit)} over the ${lim.court} limit of ${money(lim.limit)}. Some people ask for the limit and give up the rest; once judgment is entered, you can't sue for the remainder. ${CHECK}` };
    return { ok: true, amount: amt, limit: lim.limit, court: lim.court, source: lim.source, message: `${money(amt)} is within the ${lim.court} limit of ${money(lim.limit)}. ${CHECK}` };
  }

  function rules(caseData) {
    const st = state(caseData);
    const row = LIMITS[st.state];
    return { ...GENERAL, notes: row ? row.notes : [], cite: row?.cite || "", court: row?.court || "Small claims court", check: CHECK };
  }

  const facts = caseData => (Array.isArray(caseData.timeline) ? caseData.timeline : [])
    .filter(t => t && typeof t === "object" && str(t.event) && t.kind !== "testimony")
    .map(t => ({ date: str(t.date), text: str(t.event).replace(/#\[([^\]]+)\]/g, "($1)") }))
    .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));

  // Damages keeps cents; this returns dollars
  function amountClaimed(caseData, damages) {
    const D = damages || (typeof self !== "undefined" ? self.Damages : null);
    try { return D ? D.totals(caseData).principal / 100 : 0; } catch { return 0; }
  }

  /** The statement of claim, in plain words: who, how much, why (from the chronology) and the damages lines */
  function statementOfClaim(caseData, { damages, plaintiff, defendant } = {}) {
    const info = caseData.caseInfo || {};
    const P = str(plaintiff || info.plaintiff) || "Plaintiff";
    const Dn = str(defendant || info.defendant) || "Defendant";
    const D = damages || (typeof self !== "undefined" ? self.Damages : null);
    const lines = (() => { try { return D ? D.kept(caseData) : []; } catch { return []; } })();
    const amount = amountClaimed(caseData, D);
    const list = facts(caseData);
    const text = [
      `${P} claims that ${Dn} owes ${money(amount)}.`,
      "",
      "What happened:",
      ...(list.length ? list.map((f, i) => `${i + 1}. ${f.date ? `${f.date}: ` : ""}${f.text}`) : ["(Add the facts to the chronology.)"]),
      "",
      "How the amount is figured:",
      ...(lines.length ? lines.map(l => `- ${str(l.description) || l.category}: ${money(l.amount / 100)}`) : ["- (Add amounts under Damages.)"]),
      `Total: ${money(amount)}`,
      "",
      `${P} asks the court for a judgment of ${money(amount)}, plus court costs.`
    ].join("\n");
    return { text, amount, facts: list.length, lines: lines.length };
  }

  /** What to bring and say at the hearing */
  function hearingKit(caseData, { exhibits = [], people = [], damages } = {}) {
    const info = caseData.caseInfo || {};
    const list = facts(caseData);
    const amount = amountClaimed(caseData, damages);
    const key = list.slice(0, 5);
    return {
      story: [
        `Who you are: "I'm ${str(info.plaintiff) || "the plaintiff"}."`,
        `What you're asking for: "${str(info.defendant) || "The defendant"} owes me ${money(amount)}."`,
        ...key.map(f => `${f.date ? `${f.date}: ` : ""}${f.text}`),
        list.length > key.length ? `(${list.length - key.length} more facts in your chronology: mention them only if asked.)` : "",
        `End with: "I'm asking for ${money(amount)} plus court costs."`
      ].filter(Boolean),
      exhibits: exhibits.map((e, i) => ({ order: i + 1, id: str(e.id), name: str(e.name || e.description), copies: 3 })),
      witnesses: people.filter(p => p && /witness/i.test(str(p.role))).map(p => ({ name: str(p.name), knows: str(p.knows || p.notes) })),
      noShow: "If the other side doesn't come, ask the judge for a default judgment for the amount in your claim. Bring your proof of service so the judge can see they were notified.",
      reminders: ["Bring three copies of each exhibit: one for the judge, one for the other side, one for you.", "Arrive early; check in with the clerk.", "Speak to the judge, not the other side."]
    };
  }

  return { CHECK, LIMITS, GENERAL, SERVICE_METHODS, money, state, set, limitFor, checkAmount, rules, facts, statementOfClaim, hearingKit };
});
