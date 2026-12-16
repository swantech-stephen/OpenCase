// Bill of costs (#534): after winning, the court costs courts usually let the winner recover, from Time and costs,
// sorted by what's usually allowed, each with its receipt, the deadline from the judgment, and the bill with its
// declaration. Pure logic, shared with Node tests; the window is open-bill-of-costs.js.
//   caseData.billOfCosts = { excluded: [entry ids], days, judgmentOn }   (money in cents, as in time-costs.js)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BillOfCosts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const timeCosts = () => (isNode ? require("./time-costs") : self.TimeCosts);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const addDays = (iso, n) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d) + n * 86400000).toISOString().slice(0, 10); };

  const LAWS = {
    US: { rule: "Fed. R. Civ. P. 54(d)(1); 28 U.S.C. § 1920", declaration: "28 U.S.C. § 1924", days: 14,
      deadline: "Federal courts set the time in their local rules (often 14 days after judgment). Check your court's local rule." },
    GA: { rule: "O.C.G.A. § 9-15-1", declaration: "", days: 30,
      deadline: "In Georgia, the clerk usually taxes costs with the judgment; ask the clerk how and when to submit them." }
  };
  // Category → { allowed: true | false | "check", basis }
  const CATEGORY_RULES = {
    "Filing fees": { allowed: true, basis: "Fees of the clerk (28 U.S.C. § 1920(1))" },
    "Service of process": { allowed: true, basis: "Fees for service (28 U.S.C. § 1920(1)); some courts limit a private process server to what the marshal charges" },
    "Deposition transcripts": { allowed: true, basis: "Transcripts necessarily obtained for use in the case (28 U.S.C. § 1920(2))" },
    "Copies and printing": { allowed: true, basis: "Copies necessarily obtained for use in the case (28 U.S.C. § 1920(3), (4)); not copies for your own convenience" },
    "Witness fees": { allowed: true, basis: "Witness attendance and mileage at the statutory rate (28 U.S.C. §§ 1920(3), 1821)" },
    "Expert fees": { allowed: false, basis: "Your own expert's fees usually aren't costs beyond the ordinary witness fee" },
    Other: { allowed: "check", basis: "Check whether your court allows it (postage, travel and research usually aren't)" }
  };
  const CHECK = "What counts as costs, and the deadline, differ by court. Check the local rules or ask the clerk.";

  function state(caseData) {
    const b = caseData.billOfCosts && typeof caseData.billOfCosts === "object" && !Array.isArray(caseData.billOfCosts) ? caseData.billOfCosts : {};
    b.excluded = Array.isArray(b.excluded) ? b.excluded.map(String) : [];
    caseData.billOfCosts = b;
    return b;
  }
  const lawOf = law => LAWS[law] || LAWS.US;

  /** The judgment date: entered here, or from Judgment collection or Appeals */
  function judgmentOn(caseData) {
    const b = state(caseData);
    const j = caseData.judgment || {}, a = caseData.appeal || {};
    return [b.judgmentOn, j.enteredOn, a.judgmentOn].map(str).find(d => ISO.test(d)) || "";
  }

  function set(caseData, { days, judgmentOn: on, filed } = {}) {
    const b = state(caseData);
    if (filed !== undefined) b.filed = Boolean(filed);
    if (days !== undefined) b.days = Math.max(0, Math.round(Number(days) || 0)) || undefined;
    if (on !== undefined) b.judgmentOn = ISO.test(str(on)) ? str(on) : "";
    return b;
  }

  function toggle(caseData, id, include) {
    const b = state(caseData);
    b.excluded = b.excluded.filter(x => x !== String(id));
    if (!include) b.excluded.push(String(id));
    return b;
  }

  /** Every cost and time entry, sorted into usually allowed, not allowed and check, with receipt status */
  function lines(caseData) {
    const T = timeCosts();
    const excluded = new Set(state(caseData).excluded);
    return T.list(caseData).map(e => {
      const time = e.kind === "time";
      const r = time ? { allowed: false, basis: "Your own time isn't a court cost (fees need a separate motion, if the law allows them)" } : CATEGORY_RULES[e.category] || CATEGORY_RULES.Other;
      return { id: e.id, date: e.date, category: time ? "Time" : e.category, description: e.description, amount: T.valueOf(e), receipt: str(e.receipt),
        allowed: r.allowed, basis: r.basis, missingReceipt: !time && !str(e.receipt),
        included: r.allowed !== false && !excluded.has(e.id) };
    });
  }

  function totals(caseData) {
    const all = lines(caseData);
    const sum = l => l.reduce((n, x) => n + x.amount, 0);
    const inc = all.filter(l => l.included);
    return { claimed: sum(inc), count: inc.length, missingReceipts: inc.filter(l => l.missingReceipt).length, notAllowed: sum(all.filter(l => l.allowed === false)) };
  }

  /** { due, days, from, note } or null without a judgment date */
  function deadline(caseData, law) {
    const on = judgmentOn(caseData);
    const L = lawOf(law);
    const days = state(caseData).days || L.days;
    return on ? { due: addDays(on, days), days, from: on, note: L.deadline } : null;
  }

  /** For the deadline list, once there's a judgment and costs to claim */
  function deadlineEntries(caseData) {
    const law = str(caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase() === "GA" ? "GA" : "US";
    const d = deadline(caseData, law);
    if (!d || !totals(caseData).count) return [];
    return [{ id: "bill-of-costs", type: "court", kind: "costs", title: "Bill of costs", due: d.due, rule: lawOf(law).rule, servedOn: "", method: "", count: 1,
      done: Boolean(state(caseData).filed), steps: [`${d.days} days from the judgment entered ${d.from}.`, d.note] }];
  }

  /** The bill of costs body: the table, the total, the declaration; receipts cited by exhibit id */
  function body(caseData, { law = "US", filer = "The prevailing party", money = v => `$${(v / 100).toFixed(2)}`, exhibitOf = () => "" } = {}) {
    const L = lawOf(law);
    const esc = s => str(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const inc = lines(caseData).filter(l => l.included);
    const t = totals(caseData);
    const cell = "border: 1px solid #000; padding: 4px 6px;";
    const rows = inc.map(l => { const ex = exhibitOf(l.receipt); return `<tr><td style="${cell}">${esc(l.date)}</td><td style="${cell}">${esc(l.category)}</td><td style="${cell}">${esc(l.description)}</td><td style="${cell}">${ex ? `(${esc(ex)})` : "Receipt to attach"}</td><td style="${cell} text-align: right;">${money(l.amount)}</td></tr>`; }).join("");
    return `<p>${esc(filer)}, the prevailing party${judgmentOn(caseData) ? ` under the judgment entered ${esc(judgmentOn(caseData))}` : ""}, asks that the following costs be taxed against the other party under ${esc(L.rule)}.</p>
      <table style="border-collapse: collapse; width: 100%; font-size: 11pt;"><thead><tr><th style="${cell}">Date</th><th style="${cell}">Kind</th><th style="${cell}">Description</th><th style="${cell}">Receipt</th><th style="${cell}">Amount</th></tr></thead>
      <tbody>${rows}<tr><td colspan="4" style="${cell} font-weight: bold;">Total</td><td style="${cell} text-align: right; font-weight: bold;">${money(t.claimed)}</td></tr></tbody></table>
      <p><strong>Declaration.</strong> I declare under penalty of perjury that the foregoing costs are correct and were necessarily incurred in this case, and that the services for which fees have been charged were actually and necessarily performed${L.declaration ? ` (${esc(L.declaration)})` : ""}.</p>`;
  }

  return { LAWS, CATEGORY_RULES, CHECK, state, judgmentOn, set, toggle, lines, totals, deadline, deadlineEntries, body };
});
