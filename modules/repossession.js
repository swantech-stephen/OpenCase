// Car repossession and deficiency balance (#804). The loan, the repossession, the notice of sale, the sale and the
// deficiency the lender claims, checked against UCC Article 9 as most states adopted it: notice before disposition
// (§ 9-611, § 9-614), a commercially reasonable sale (§ 9-610), the right to redeem before the sale (§ 9-623), the
// explanation of the deficiency (§ 9-616) and the consumer remedy (§ 9-625(c)(2)). Pure: shared with Node tests.
// Amounts in cents.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Repossession = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const days = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  function cents(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return Math.round(v * 100);
    const n = Number(String(v).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }
  const money = c => `$${((c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const TEXT = ["lender", "lenderAddress", "account", "vehicle", "vin", "breachNote", "propertyLeft"];
  const DATES = ["contractOn", "defaultOn", "repoOn", "propertyRequestedOn", "propertyReturnedOn", "noticeOn", "saleOn", "explanationRequestedOn", "explanationReceivedOn", "deficiencyLetterOn"];
  const MONEY = ["amountFinanced", "financeCharge", "balanceAtRepo", "repoExpenses", "salePrice", "valuation", "deficiencyClaimed"];
  const SALES = { private: "Private sale", public: "Public auction", unknown: "Not stated" };

  function read(caseData) {
    const r = caseData && caseData.repossession && typeof caseData.repossession === "object" ? caseData.repossession : {};
    const out = { breachOfPeace: Boolean(r.breachOfPeace), saleKind: SALES[r.saleKind] ? r.saleKind : "unknown" };
    TEXT.concat(DATES).forEach(k => { out[k] = r[k] || ""; });
    MONEY.forEach(k => { out[k] = r[k] == null ? null : r[k]; });
    return out;
  }
  function set(caseData, fields = {}) {
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    if (fields.saleKind && !SALES[fields.saleKind]) return { error: "Sale is private, public or unknown." };
    if (!caseData.repossession || typeof caseData.repossession !== "object") caseData.repossession = {};
    const r = caseData.repossession;
    TEXT.concat(DATES).forEach(k => { if (fields[k] !== undefined) r[k] = str(fields[k]); });
    MONEY.forEach(k => { if (fields[k] !== undefined) r[k] = cents(fields[k]); });
    if (fields.breachOfPeace !== undefined) r.breachOfPeace = fields.breachOfPeace === true || fields.breachOfPeace === "true";
    if (fields.saleKind) r.saleKind = fields.saleKind;
    if (r.vin) r.vin = r.vin.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return { repossession: read(caseData) };
  }

  function figures(caseData) {
    const r = read(caseData);
    const computed = r.balanceAtRepo != null && r.salePrice != null ? r.balanceAtRepo + (r.repoExpenses || 0) - r.salePrice : null;
    const gap = computed != null && r.deficiencyClaimed != null ? r.deficiencyClaimed - computed : null;
    const priceShare = r.salePrice != null && r.valuation ? r.salePrice / r.valuation : null;
    const noticeDays = r.noticeOn && r.saleOn ? days(r.noticeOn, r.saleOn) : null;
    const minimumRemedy = r.amountFinanced != null && r.financeCharge != null ? r.financeCharge + Math.round(r.amountFinanced / 10) : null;
    const explanationDue = r.explanationRequestedOn ? iso(ms(r.explanationRequestedOn) + 14 * 86400000) : "";
    return { computed, gap, priceShare, noticeDays, minimumRemedy, explanationDue };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const r = read(caseData), f = figures(caseData), out = [];
    if (r.breachOfPeace) out.push("You marked a breach of the peace (for example, taking the car over your objection, from a locked garage, or with a threat). UCC § 9-609 allows repossession only without a breach of the peace; write down exactly what happened and who saw it.");
    if (r.propertyLeft && !r.propertyReturnedOn) out.push("Ask in writing for the personal property that was in the car, with a list. Keep a copy.");
    if (r.repoOn && !r.saleOn && !r.noticeOn) out.push("Watch the mail for the notice of sale (§ 9-611). Before the sale, you can usually redeem the car by paying the full balance and expenses (§ 9-623); some states also allow reinstating the loan by catching up.");
    if (r.saleOn && !r.noticeOn) out.push("No notice of the sale is recorded. A missing notice can limit or bar a deficiency in many states, and may allow damages (§ 9-625).");
    if (f.noticeDays != null && f.noticeDays < 10) out.push(`The notice came ${f.noticeDays} day${f.noticeDays === 1 ? "" : "s"} before the sale. Ten days is the safe harbor for non-consumer deals (§ 9-612); for a consumer, whether the time was reasonable is a fact question.`);
    if (f.priceShare != null && f.priceShare < 0.7) out.push(`The car sold for ${Math.round(f.priceShare * 100)}% of the value you entered. Every part of the sale must be commercially reasonable (§ 9-610); a low price alone isn't enough, but it's a reason to ask how the car was sold.`);
    if (f.gap != null && f.gap > 0) out.push(`The lender claims ${money(r.deficiencyClaimed)}, ${money(f.gap)} more than the balance plus expenses less the sale price (${money(f.computed)}). Ask for an itemized explanation (§ 9-616).`);
    if (r.deficiencyClaimed && !r.explanationRequestedOn) out.push("Ask for a written explanation of how the deficiency was calculated (§ 9-616). For consumer goods the lender must answer within 14 days of the request.");
    if (f.explanationDue && !r.explanationReceivedOn && f.explanationDue < today) out.push(`The explanation was due ${f.explanationDue} (14 days after your request).`);
    if (f.minimumRemedy && (r.saleOn && !r.noticeOn || r.breachOfPeace)) out.push(`If a court finds the lender didn't follow Article 9 in a consumer deal, the minimum recovery under § 9-625(c)(2) is the finance charge plus 10% of the amount financed: ${money(f.minimumRemedy)} by these numbers.`);
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const head = (r, today, re) => `<p>${esc(fmt(today))}</p><p>${esc(r.lender || "[Lender]")}<br>${esc(r.lenderAddress) || "[Address]"}</p>
<p><strong>Re: ${re}; account ${esc(r.account || "[number]")}${r.vehicle ? `; ${esc(r.vehicle)}` : ""}${r.vin ? `, VIN ${esc(r.vin)}` : ""}</strong></p>`;
  const sign = me => `<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>[Address, phone and email]</p>`;

  function accountingHtml(caseData, { me = "", today = todayIso() } = {}) {
    const r = read(caseData);
    return `${head(r, today, "Request for an explanation of the deficiency and an accounting")}
<p>${r.repoOn ? `You repossessed the vehicle on ${esc(fmt(r.repoOn))}. ` : ""}${r.saleOn ? `I understand it was sold on ${esc(fmt(r.saleOn))}. ` : ""}Under UCC § 9-616 as adopted in my state, please send a written explanation of any deficiency you claim, showing:</p>
<ol><li>The amount owed when the vehicle was repossessed, with how it was calculated</li><li>The amount received from the sale, and the date, place and method of the sale and who bought it</li><li>Each expense charged (repossession, storage, preparing and selling), with receipts</li><li>Credits, rebates of unearned interest or insurance, and refunds applied</li><li>The deficiency or surplus</li></ol>
<p>Please also send copies of the notice of sale you mailed to me and proof of mailing, and any condition report or appraisal of the vehicle.</p>
${r.propertyLeft && !r.propertyReturnedOn ? `<p>My personal property was in the vehicle: ${esc(r.propertyLeft)}. Please tell me when and where I can pick it up.</p>` : ""}
${sign(me)}`;
  }

  function disputeHtml(caseData, { me = "", today = todayIso() } = {}) {
    const r = read(caseData), f = figures(caseData), points = [];
    if (r.saleOn && !r.noticeOn) points.push("I did not receive a notice of the sale before it happened.");
    if (f.noticeDays != null && f.noticeDays < 10) points.push(`The notice was dated only ${f.noticeDays} days before the sale.`);
    if (f.priceShare != null && f.priceShare < 0.7) points.push(`The vehicle sold for ${esc(money(r.salePrice))}, far below its value of about ${esc(money(r.valuation))}.`);
    if (f.gap != null && f.gap > 0) points.push(`The amount claimed is ${esc(money(f.gap))} more than the balance and expenses less the sale price.`);
    if (r.breachOfPeace) points.push(`The repossession was not peaceful: ${esc(r.breachNote) || "[what happened]"}.`);
    return `${head(r, today, `Dispute of the deficiency${r.deficiencyClaimed ? ` of ${esc(money(r.deficiencyClaimed))}` : ""}`)}
<p>I dispute the deficiency you claim${r.deficiencyLetterOn ? ` in your letter dated ${esc(fmt(r.deficiencyLetterOn))}` : ""}.</p>
${points.length ? `<ul>${points.map(p => `<li>${p}</li>`).join("")}</ul>` : "<p>[Why the amount is wrong.]</p>"}
<p>Please send the itemized explanation and records requested, and stop collection until this is resolved. If the deficiency has been reported to a credit bureau, please report it as disputed.</p>
${sign(me)}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const r = read(caseData), f = figures(caseData), out = [];
    if (r.saleOn && r.saleOn >= today) out.push({ id: "repo-sale", type: "watch", kind: "repo-sale", title: "Car sale date: the right to redeem ends at the sale", due: r.saleOn, rule: "UCC § 9-623; the notice of sale", steps: ["To redeem, the full balance and expenses are usually due before the sale. Ask the lender for the exact payoff in writing."], servedOn: r.noticeOn, method: "", count: 1, done: false });
    if (f.explanationDue && !r.explanationReceivedOn && f.explanationDue >= today) out.push({ id: "repo-explanation", type: "watch", kind: "repo-explanation", title: `${r.lender || "Lender"}'s explanation of the deficiency due`, due: f.explanationDue, rule: "14 days after the request (UCC § 9-616)", steps: ["If nothing arrives, write again and keep proof."], servedOn: r.explanationRequestedOn, method: "", count: 1, done: false });
    return out;
  }

  return { SALES, cents, money, read, set, figures, warnings, accountingHtml, disputeHtml, deadlineEntries };
});
