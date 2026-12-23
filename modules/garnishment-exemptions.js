// Protect your money from garnishment (#714): for someone who owes a judgment and finds a bank account or paycheck
// garnished. Records the garnishment and each source of the money in it, shows which exemptions may apply (federal
// benefits 31 C.F.R. part 212 and the anti-assignment statutes; the wage limit in 15 U.S.C. § 1673; state exemptions,
// Georgia O.C.G.A. § 44-13-100), computes the federal wage limit, tracks the claim deadline from the notice, and drafts
// the claim of exemption and request for a hearing, and a letter to the bank (#853). Pure logic shared with the tests; the window is
// open-garnishment-exemptions.js.
//   caseData.garnishment = { kind, garnishee, servedOn, claimDue, held (cents), weeklyPay (cents),
//                            sources: [{ kind, amount (cents), note }], claimFiledOn, hearingOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GarnishmentExemptions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = c => `$${(Math.abs(Number(c) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => {
    if (typeof v === "number") return Math.max(0, Math.round(v));
    const m = /\d[\d,]*(?:\.\d{1,2})?/.exec(str(v).replace(/\s/g, ""));
    return m ? Math.round(Number(m[0].replace(/,/g, "")) * 100) : 0;
  };
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const KINDS = { bank: "A bank account", wages: "My paycheck", other: "Other property" };
  /** Where money comes from, and the law that may protect it. `federal` marks benefits a bank must protect automatically. */
  const SOURCES = {
    socialSecurity: { label: "Social Security or SSI", law: "42 U.S.C. § 407; 31 C.F.R. part 212", federal: true },
    veterans: { label: "Veterans benefits", law: "38 U.S.C. § 5301; 31 C.F.R. part 212", federal: true },
    federalRetirement: { label: "Federal or railroad retirement", law: "5 U.S.C. § 8346; 45 U.S.C. § 231m; 31 C.F.R. part 212", federal: true },
    unemployment: { label: "Unemployment benefits", law: "state law (Georgia: O.C.G.A. § 34-8-252)", ga: "O.C.G.A. § 34-8-252" },
    workersComp: { label: "Workers' compensation", law: "state law (Georgia: O.C.G.A. § 34-9-84)", ga: "O.C.G.A. § 34-9-84" },
    publicAssistance: { label: "Public assistance (TANF, SNAP)", law: "state law (Georgia: O.C.G.A. § 49-4-35)", ga: "O.C.G.A. § 49-4-35" },
    support: { label: "Child support or alimony I receive", law: "state law (Georgia: O.C.G.A. § 44-13-100(a)(2)(D))", ga: "O.C.G.A. § 44-13-100(a)(2)(D)" },
    retirement: { label: "Retirement account (401(k), IRA, pension)", law: "29 U.S.C. § 1056(d) for ERISA plans; state law for IRAs (Georgia: O.C.G.A. § 18-4-22)", ga: "O.C.G.A. § 18-4-22" },
    wages: { label: "Wages", law: "15 U.S.C. § 1673 limits the amount; some states protect more" },
    other: { label: "Other", law: "" }
  };
  const FED_MIN_WAGE = 725; // cents per hour; 15 U.S.C. § 1673(a)(2) uses 30 times it per week

  /** Read-only: never adds caseData.garnishment just by looking. */
  function state(caseData) {
    const v = caseData && caseData.garnishment && typeof caseData.garnishment === "object" ? caseData.garnishment : {};
    return { kind: KINDS[v.kind] ? v.kind : "bank", garnishee: str(v.garnishee), servedOn: iso(v.servedOn), claimDue: iso(v.claimDue), held: cents(v.held), weeklyPay: cents(v.weeklyPay),
      sources: (Array.isArray(v.sources) ? v.sources : []).filter(s => s && SOURCES[s.kind]).map(s => ({ kind: s.kind, amount: cents(s.amount), note: str(s.note) })),
      claimFiledOn: iso(v.claimFiledOn), hearingOn: iso(v.hearingOn) };
  }
  /** Numbers are cents; strings are dollars. */
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (KINDS[f.kind]) v.kind = f.kind;
    if ("garnishee" in f) v.garnishee = str(f.garnishee).slice(0, 300);
    for (const k of ["held", "weeklyPay"]) if (k in f) v[k] = cents(f[k]);
    for (const k of ["servedOn", "claimDue", "claimFiledOn", "hearingOn"]) if (k in f) v[k] = iso(f[k]);
    caseData.garnishment = v;
    return v;
  }
  function addSource(caseData, s = {}) {
    if (!SOURCES[s.kind]) return { error: "Pick where the money came from." };
    const v = set(caseData, {});
    const item = { kind: s.kind, amount: cents(s.amount), note: str(s.note).slice(0, 500) };
    v.sources.push(item);
    return { item };
  }
  function removeSource(caseData, i) { const v = set(caseData, {}); v.sources.splice(Number(i), 1); return v; }

  /** Federal wage limit for an ordinary debt: the lesser of 25% of weekly disposable pay or pay above 30 × the minimum wage. */
  function wageLimit(weeklyCents) {
    const d = cents(weeklyCents), floor = 30 * FED_MIN_WAGE;
    const max = Math.max(0, Math.min(Math.floor(d * 0.25), d - floor));
    return { weekly: d, maxTaken: max, protected: d - max, floor };
  }
  const exemptTotal = caseData => state(caseData).sources.filter(s => s.kind !== "other" && s.kind !== "wages").reduce((a, s) => a + s.amount, 0);

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const v = state(caseData), out = [], ga = str(l).toUpperCase() === "GA";
    if (!v.claimDue) out.push("Find the deadline to claim exemptions on the notice you received and enter it. These deadlines are short, often 10 to 20 days.");
    else if (!v.claimFiledOn) out.push(v.claimDue < today ? `The claim deadline on your notice (${v.claimDue}) has passed. Ask the clerk right away whether you can still file; some courts allow a late claim before the money is paid out.`
      : `File your claim of exemption by ${v.claimDue}. Ask for a hearing in the same filing.`);
    if (v.kind === "bank") {
      if (v.sources.some(s => SOURCES[s.kind].federal)) out.push("Banks must automatically protect two months of federal benefits that were direct-deposited into the account (31 C.F.R. part 212). If they froze that money anyway, show the bank and the court your benefit statements.");
      if (!v.sources.length) out.push("List what money went into the account, by source. Exempt money keeps its protection in the bank if you can trace it, so bring bank statements showing the deposits.");
    }
    if (v.kind === "wages") {
      if (v.weeklyPay) { const w = wageLimit(v.weeklyPay); out.push(`Federal law lets them take at most ${money(w.maxTaken)} a week from ${money(w.weekly)} of weekly take-home pay (15 U.S.C. § 1673). Child support, taxes and student loans have different limits.`); }
      else out.push("Enter your weekly take-home pay (after required deductions) to see the most that can be taken.");
    }
    const total = exemptTotal(caseData);
    if (total && v.held) out.push(total >= v.held ? `The sources you listed as possibly exempt (${money(total)}) cover all ${money(v.held)} held.` : `The sources you listed as possibly exempt (${money(total)}) are less than the ${money(v.held)} held; the rest may not be protected.`);
    if (ga) out.push("Georgia also protects some property in O.C.G.A. § 44-13-100, and the garnishment notice includes a claim form (O.C.G.A. § 18-4-1 et seq.). File it with the court named on the notice.");
    out.push("If you can't pay the judgment, ask the creditor about a payment plan; also consider whether bankruptcy would stop the garnishment. Free legal aid can help. This is information, not legal advice.");
    return out;
  }

  function claimHtml(caseData, { law: l = "US", debtor = "Defendant" } = {}) {
    const v = state(caseData), ga = str(l).toUpperCase() === "GA", p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const out = [p(`${esc(debtor)} claims that the ${v.kind === "wages" ? "wages" : v.kind === "bank" ? "funds" : "property"} held by ${esc(v.garnishee || "the garnishee")}${v.held ? ` (${money(v.held)})` : ""} are exempt from garnishment, in whole or in part, and asks for a hearing.`)];
    v.sources.forEach((s, i) => {
      const d = SOURCES[s.kind], cite = ga && d.ga ? d.ga : d.law;
      out.push(p(`${i + 1}. ${s.amount ? `${money(s.amount)} ` : ""}${s.kind === "wages" ? "is wages" : `comes from ${esc(d.label.toLowerCase())}`}${s.note ? ` (${esc(s.note)})` : ""}${cite ? `, which is protected under ${esc(cite)}` : ""}.`));
    });
    if (!v.sources.length) out.push(p("1. [Each source of the money held, the amount, and the law that protects it.]"));
    if (v.kind === "wages" && v.weeklyPay) { const w = wageLimit(v.weeklyPay); out.push(p(`${esc(debtor)}'s weekly disposable earnings are ${money(w.weekly)}; no more than ${money(w.maxTaken)} a week may be garnished (15 U.S.C. § 1673(a)).`)); }
    out.push(p(`${esc(debtor)} asks the Court to set a hearing, to release the exempt ${v.kind === "wages" ? "wages" : "funds"} to ${esc(debtor)}, and to grant any other relief that is just. Copies of statements showing the source of the funds are attached.`));
    return out.join("");
  }

  /** A letter to the bank (#853): apply the automatic federal-benefits protection, and release exempt money. */
  function bankLetterHtml(caseData, { name = "", today = todayIso() } = {}) {
    const v = state(caseData), p = t => `<p style="margin: 0 0 12pt 0;">${t}</p>`;
    const fed = v.sources.filter(s => SOURCES[s.kind].federal), other = v.sources.filter(s => !SOURCES[s.kind].federal && s.kind !== "other" && s.kind !== "wages");
    const line = s => `<li>${esc(SOURCES[s.kind].label)}${s.amount ? `: ${money(s.amount)}` : ""}${s.note ? ` (${esc(s.note)})` : ""}${SOURCES[s.kind].law ? `. ${esc(SOURCES[s.kind].law)}` : ""}</li>`;
    const out = [p(esc(today)), p(`${esc(v.garnishee || "[Bank name]")}<br>Attn: Garnishment / Legal Processing Department`),
      p(`<strong>Re: Garnishment of my account${v.servedOn ? `, notice received ${esc(v.servedOn)}` : ""}${v.held ? `; ${money(v.held)} held` : ""}</strong>`),
      p("To whom it may concern:"),
      p("My account was frozen because of a garnishment. Some or all of the money in it comes from sources that the law protects.")];
    if (fed.length) out.push(p("Federal benefits were directly deposited into this account. Under 31 C.F.R. part 212, a bank that receives a garnishment order must review the account and leave the account holder full access to the protected amount: the total of these benefits deposited during the two months before the review. Please confirm that you did that review and release the protected amount to me."),
      `<ul style="margin: 0 0 12pt 0;">${fed.map(line).join("")}</ul>`);
    if (other.length) out.push(p("The account also holds money that state or federal law exempts from garnishment. I am claiming these exemptions with the court and ask that you not pay this money to the creditor while my claim is pending:"),
      `<ul style="margin: 0 0 12pt 0;">${other.map(line).join("")}</ul>`);
    if (!fed.length && !other.length) out.push(p("[List each source of the money in the account, the amount, and the law that protects it.]"));
    out.push(p("Please send me, in writing, the date you received the order, the amount you froze, the protected amount you calculated, and any fees you charged. Copies of my benefit statements and bank statements showing the deposits are enclosed."),
      p("Sincerely,"), p(`${esc(name || "[Your name]")}<br>[Account number, last four digits]<br>[Address and phone]`));
    return out.join("");
  }

  /** The claim deadline from the notice, for Deadlines (deadline-rules.js). */
  function deadlineEntries(caseData) {
    const raw = caseData && caseData.garnishment;
    if (!raw || typeof raw !== "object") return [];
    const v = state(caseData);
    const out = v.hearingOn ? [{ id: "garnishment-hearing", type: "court", kind: "hearing", title: "Garnishment exemption hearing", due: v.hearingOn, rule: "the hearing date the court set",
      steps: ["Bring benefit award letters and bank statements that trace each deposit.", "Bring two copies of your claim of exemption.", "Arrive early; ask the clerk where the hearing is held."], servedOn: "", method: "", count: 1, done: false }] : [];
    if (!v.claimDue) return out;
    return [{ id: "garnishment-claim", type: "court", kind: "exemption", title: "Claim exemptions from the garnishment", due: v.claimDue, rule: "the deadline on the garnishment notice",
      steps: ["File the claim of exemption with the court on the notice.", "Attach statements that show where the money came from.", "Ask for a hearing."], servedOn: v.servedOn, method: "", count: 1, done: !!v.claimFiledOn }, ...out];
  }

  return { KINDS, SOURCES, state, set, addSource, removeSource, wageLimit, warnings, claimHtml, bankLetterHtml, deadlineEntries };
});
