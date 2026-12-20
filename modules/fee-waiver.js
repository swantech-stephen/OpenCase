// Fee waiver (#499): ask the court to let you file without paying the fees (in forma pauperis). A short form for
// income, household, expenses, assets and debts; the numbers set against the federal poverty guidelines for the
// household size (shown, never a prediction of what the court will do); the affidavit or declaration drafted from
// them; and the court's answer tracked, with a deadline to pay on the calendar if it's denied.
//
//   caseData.feeWaiver = { household, region, income: {…}, expenses: {…}, assets: {…}, benefits: [..], debts,
//     employer, explain, filedOn, outcome, payBy, note }
//
// The guideline figures were entered from memory for the year shown; the source link has the current ones.
// Pure logic, no DOM code; shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FeeWaiver = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = v => { const n = Number(str(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  const money = n => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  const GUIDELINES = {
    year: 2025, source: "https://aspe.hhs.gov/topics/poverty-economic-mobility/poverty-guidelines",
    regions: { "48": { label: "The 48 contiguous states and D.C.", first: 15650, each: 5500 }, AK: { label: "Alaska", first: 19550, each: 6880 }, HI: { label: "Hawaii", first: 17990, each: 6330 } }
  };
  const INCOME = { wages: "Wages or salary (after taxes)", selfEmployment: "Self-employment", benefits: "Social Security, disability or unemployment", support: "Child support or alimony received", other: "Other income (gifts, help from family, rent received)" };
  const EXPENSES = { housing: "Rent or mortgage", utilities: "Utilities and phone", food: "Food", transport: "Transportation", medical: "Medical and insurance", childcare: "Childcare", support: "Child support or alimony paid", debts: "Payments on debts", other: "Other necessary expenses" };
  const ASSETS = { cash: "Cash and bank accounts", vehicle: "Vehicles (value minus loan)", home: "Home or land (value minus mortgage)", other: "Other things of value" };
  const BENEFITS = { snap: "SNAP (food stamps)", medicaid: "Medicaid", ssi: "SSI", tanf: "TANF / cash assistance", housing: "Public housing or Section 8", liheap: "LIHEAP (energy assistance)" };
  const OUTCOMES = { "": "Not decided yet", granted: "Granted", partial: "Partly granted", denied: "Denied", "pay-by": "Ordered to pay by a date" };

  const LAWS = {
    US: { name: "Application to proceed without prepaying fees or costs (in forma pauperis)", cite: "28 U.S.C. § 1915", form: "AO 240", oath: "declaration",
      note: "Federal district courts use form AO 240 (or AO 239, the long form). Your court's website may have its own version." },
    GA: { name: "Affidavit of indigence (pauper's affidavit)", cite: "O.C.G.A. § 9-15-2", form: "", oath: "affidavit",
      note: "Georgia courts take a sworn affidavit of indigence, signed in front of a notary or the clerk. Many clerks have their own form." }
  };
  const OTHER = { name: "Application for a waiver of court fees", cite: "", form: "", oath: "affidavit", note: "Most courts have their own fee waiver form; ask the clerk or check the court's website." };
  const lawOf = id => LAWS[id] || OTHER;

  function clean(f = {}, old = {}) {
    const v = { ...old, ...f };
    const group = (keys, src) => Object.fromEntries(Object.keys(keys).map(k => [k, num((src || {})[k])]));
    return {
      household: Math.max(1, Math.min(20, Math.round(Number(v.household) || 1))),
      region: GUIDELINES.regions[v.region] ? v.region : "48",
      income: group(INCOME, v.income), expenses: group(EXPENSES, v.expenses), assets: group(ASSETS, v.assets),
      benefits: (Array.isArray(v.benefits) ? v.benefits : []).filter(b => BENEFITS[b]),
      employer: str(v.employer).slice(0, 200), debts: str(v.debts).slice(0, 1000), explain: str(v.explain).slice(0, 2000),
      filedOn: ISO.test(str(v.filedOn)) ? str(v.filedOn) : "",
      outcome: OUTCOMES[v.outcome] != null ? v.outcome : "", payBy: ISO.test(str(v.payBy)) ? str(v.payBy) : "",
      note: str(v.note).slice(0, 1000)
    };
  }

  // Household spending in Payments (expenses.js's personal categories) and the fee waiver's kinds of expense
  const FROM_CATEGORY = { Housing: "housing", Utilities: "utilities", Groceries: "food", Transportation: "transport", Medical: "medical", Insurance: "medical", "Childcare and education": "childcare", "Debt payments": "debts" };
  const isNode = typeof module === "object" && module.exports;
  const expensesLib = () => (isNode ? require("./expenses") : self.Expenses);

  /**
   * Monthly averages of the money paid out in Payments over the last `months` full months before today, by the fee
   * waiver's kinds of expense (#1163), for the person to check before anything is filled. A line's own category is
   * used when it is one of the household ones, or one is guessed from its description; business and farm costs and
   * lines that can't be placed are left out (and counted). Returns
   * { from, to, months, expenses: { kind: dollars }, counts: { kind: lines }, skipped, used }.
   */
  function fromPayments(caseData, { months = 3, today = new Date() } = {}) {
    const n = Math.max(1, Math.min(12, Math.round(Number(months) || 3)));
    const t = typeof today === "string" ? new Date(`${today}T12:00:00Z`) : today;
    const ym = (y, m) => `${y}-${String(m + 1).padStart(2, "0")}`;
    const list = [];
    for (let i = n; i >= 1; i--) { const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1)); list.push(ym(d.getUTCFullYear(), d.getUTCMonth())); }
    const lines = (caseData && caseData.payments && Array.isArray(caseData.payments.lines)) ? caseData.payments.lines : [];
    const sums = {}, counts = {};
    let skipped = 0, used = 0;
    const E = expensesLib();
    for (const l of lines) {
      if (!l || (l.kind !== "payment" && l.kind !== "receipt") || !list.includes(str(l.date).slice(0, 7))) continue;
      const kind = FROM_CATEGORY[l.category] || (!l.category && E ? FROM_CATEGORY[E.guess(l, "personal")] : "") || (l.category === "Other" ? "other" : "");
      if (!kind) { skipped++; continue; }
      sums[kind] = (sums[kind] || 0) + (Number(l.amount) || 0);
      counts[kind] = (counts[kind] || 0) + 1; used++;
    }
    const expenses = Object.fromEntries(Object.entries(sums).map(([k, c]) => [k, Math.round(c / n) / 100]));
    return { from: list[0], to: list[list.length - 1], months: n, expenses, counts, skipped, used };
  }

  /** The poverty guideline (a year's income) for a household size and region */
  function povertyLine(household, region = "48") {
    const r = GUIDELINES.regions[region] || GUIDELINES.regions["48"];
    const n = Math.max(1, Math.round(Number(household) || 1));
    return r.first + r.each * (n - 1);
  }

  const sum = o => Math.round(Object.values(o || {}).reduce((a, b) => a + (Number(b) || 0), 0) * 100) / 100;

  /** The numbers to show: monthly income and expenses, assets, and income as a share of the guideline */
  function numbers(f) {
    const c = clean(f);
    const monthlyIncome = sum(c.income);
    const monthlyExpenses = sum(c.expenses);
    const line = povertyLine(c.household, c.region);
    const yearly = Math.round(monthlyIncome * 12 * 100) / 100;
    return {
      household: c.household, monthlyIncome, yearlyIncome: yearly, monthlyExpenses, leftOver: Math.round((monthlyIncome - monthlyExpenses) * 100) / 100,
      assets: sum(c.assets), guideline: line, guidelineYear: GUIDELINES.year, percentOfGuideline: line ? Math.round(yearly / line * 100) : 0,
      benefits: c.benefits.map(b => BENEFITS[b])
    };
  }

  /** Plain sentences describing the numbers; never says whether the court will grant it */
  function summary(f) {
    const n = numbers(f);
    const out = [
      `Household of ${n.household}: income ${money(n.monthlyIncome)} a month (${money(n.yearlyIncome)} a year).`,
      `The ${n.guidelineYear} federal poverty guideline for a household of ${n.household} is ${money(n.guideline)} a year; this income is ${n.percentOfGuideline}% of it.`,
      `Necessary expenses are ${money(n.monthlyExpenses)} a month, leaving ${n.leftOver < 0 ? `a shortfall of ${money(-n.leftOver)}` : money(n.leftOver)}.`,
      `Assets total ${money(n.assets)}.`
    ];
    if (n.benefits.length) out.push(`Receives ${n.benefits.join(", ")}. Some courts treat these benefits as showing that you qualify.`);
    out.push("Each court decides for itself; many use 125% to 200% of the guideline as a rule of thumb, and some look mostly at what is left after expenses.");
    return out;
  }

  /** The body of the affidavit or declaration (the caption and signature block come from the app) */
  function bodyHtml(f, { name = "", lawId = "", court = "" } = {}) {
    const c = clean(f);
    const law = lawOf(lawId);
    const n = numbers(c);
    const who = esc(name || "the undersigned");
    const rows = (keys, vals) => Object.entries(keys).filter(([k]) => vals[k]).map(([k, label]) => `<tr><td>${esc(label)}</td><td style="text-align:right">${money(vals[k])}</td></tr>`).join("")
      || `<tr><td colspan="2">None</td></tr>`;
    const table = (title, keys, vals, total) => `<p><strong>${title}</strong></p><table style="width:100%;border-collapse:collapse" border="1" cellpadding="4">${rows(keys, vals)}<tr><td><strong>Total</strong></td><td style="text-align:right"><strong>${money(total)}</strong></td></tr></table>`;
    const swear = law.oath === "declaration"
      ? "I declare under penalty of perjury that the foregoing is true and correct (28 U.S.C. § 1746)."
      : "I swear or affirm that the statements above are true.";
    return `<p style="text-indent:36pt">I, ${who}, ${law.oath === "declaration" ? "declare" : "being sworn, state"} that I am unable to pay the costs of this proceeding${law.cite ? ` and ask the court to allow me to proceed without prepaying fees or costs under ${esc(law.cite)}` : " and ask the court to waive the fees and costs"}. In support, I state:</p>
      <ol>
        <li>My household has ${n.household} ${n.household === 1 ? "person" : "people"}, including me.</li>
        <li>${c.employer ? `I work for ${esc(c.employer)}.` : "I am not currently employed, or my employment is listed in my income below."}</li>
        <li>${table("My monthly income", INCOME, c.income, n.monthlyIncome)}</li>
        <li>${table("My necessary monthly expenses", EXPENSES, c.expenses, n.monthlyExpenses)}</li>
        <li>${table("What I own", ASSETS, c.assets, n.assets)}</li>
        ${c.benefits.length ? `<li>I receive these public benefits: ${esc(n.benefits.join(", "))}.</li>` : ""}
        ${c.debts ? `<li>My debts: ${esc(c.debts)}</li>` : ""}
        ${c.explain ? `<li>${esc(c.explain)}</li>` : ""}
      </ol>
      <p style="text-indent:36pt">Because of my poverty, I cannot pay the fees and costs of this proceeding${court ? ` in ${esc(court)}` : ""} and still provide for myself and my household.</p>
      <p style="text-indent:36pt">${swear}</p>`;
  }

  /** The notary block for a sworn affidavit */
  function notaryHtml(lawId) {
    if (lawOf(lawId).oath === "declaration") return "";
    return `<p style="margin-top:24pt">Sworn to and subscribed before me this ____ day of ______________, 20___.</p>
      <p>______________________________<br>Notary Public / Clerk<br>My commission expires: __________</p>`;
  }

  /** A calendar entry for paying the fee, when the court denies the waiver and sets a date */
  function payEvent(f) {
    const c = clean(f);
    if (!(c.outcome === "denied" || c.outcome === "pay-by" || c.outcome === "partial") || !c.payBy) return null;
    return { type: "Deadline", date: c.payBy, title: "Pay the filing fee (fee waiver not granted in full)", notes: c.note || "", feeWaiver: true };
  }

  /** Puts the pay-by date on the clerk calendar, replacing an earlier one; removes it when no longer needed */
  function syncCalendar(caseData, f) {
    const list = Array.isArray(caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : (caseData.clerkCalendarEvents = []);
    const ev = payEvent(f);
    const i = list.findIndex(e => e && e.feeWaiver);
    if (!ev) { if (i >= 0) list.splice(i, 1); return null; }
    if (i >= 0) list[i] = { ...list[i], ...ev }; else list.push(ev);
    return ev;
  }

  /** A court form on record that looks like the court's own fee waiver form */
  function courtForm(forms) {
    return (Array.isArray(forms) ? forms : []).find(f => /fee waiver|waive|pauper|indigen|in forma|ifp|without prepaying|\bao ?24[09]\b/i.test(str(f && f.title))) || null;
  }

  return { fromPayments, GUIDELINES, INCOME, EXPENSES, ASSETS, BENEFITS, OUTCOMES, LAWS, lawOf, clean, povertyLine, numbers, summary, bodyHtml, notaryHtml, payEvent, syncCalendar, courtForm, money };
});
