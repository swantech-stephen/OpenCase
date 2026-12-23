// Solar panel or home energy contract problems (#992): door-to-door and phone solar sales often promise savings that
// don't appear, leave systems uninstalled or not connected (no permission to operate), misstate the tax credit, or
// hide a loan, lease or lien. A sale made at home can usually be cancelled within three business days (FTC
// Cooling-Off Rule; some states give longer, especially to older buyers), the FTC Holder Rule lets many buyers raise
// claims against the seller with the lender that financed it, and contractor license boards and attorneys general take
// complaints. Keeps the contract, the problems, monthly bills B1.. (utility bill, solar payment, production vs promise),
// the letters, documents (exhibits), and drafts a cancellation notice, a demand to fix or unwind and a lender dispute.
//
//   caseData.solarContract = { company, lender, deal, salesHow, signedOn, cancelDays, cancelledOn, price, monthly,
//     promisedSavings, installedOn, ptoOn, problems: { key: true }, demandSentOn, responseDays, answerOn,
//     bills: [{ id: B1, month, utility, payment, produced, promised }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.SolarContract) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SolarContract = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const CoolingOff = () => (typeof module === "object" && module.exports ? require("./cooling-off") : self.CoolingOff);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MONTH = /^\d{4}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const kwh = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0; };
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const DEALS = { loan: "Bought with a loan", lease: "Lease", ppa: "Power purchase agreement (PPA)", cash: "Paid cash" };
  const SALES = { door: "At my home", phone: "By phone or online", store: "At their office or a store" };
  const PROBLEMS = { notInstalled: "Not installed or not finished", notConnected: "Installed but not turned on (no permission to operate)", underproducing: "Makes less power than promised",
    roof: "Roof damage or leaks", savings: "Savings were misrepresented", taxCredit: "Tax credit was misrepresented", signature: "Signed electronically without understanding, or signature not mine", lien: "A lien or filing on my home I didn't expect" };
  const DEFAULT_CANCEL = 3;
  const DEFAULT_RESPONSE = 30;
  const DATES = ["signedOn", "cancelledOn", "installedOn", "ptoOn", "demandSentOn", "answerOn"];
  const TEXT = ["company", "lender"];
  const MONEY = ["price", "monthly", "promisedSavings"];
  const TAG = "solar-contract";

  function bill(x) { return { id: str(x.id), month: MONTH.test(str(x.month)) ? str(x.month) : "", utility: stored(x.utility), payment: stored(x.payment), produced: kwh(x.produced), promised: kwh(x.promised) }; }
  function read(caseData) {
    const t = caseData && caseData.solarContract && typeof caseData.solarContract === "object" ? caseData.solarContract : {};
    const problems = {}; for (const k of Object.keys(PROBLEMS)) if (t.problems && t.problems[k]) problems[k] = true;
    const out = { deal: DEALS[t.deal] ? t.deal : "loan", salesHow: SALES[t.salesHow] ? t.salesHow : "door", problems,
      cancelDays: Number.isInteger(t.cancelDays) && t.cancelDays > 0 ? t.cancelDays : DEFAULT_CANCEL, responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_RESPONSE,
      bills: (Array.isArray(t.bills) ? t.bills : []).filter(x => x && x.id).map(bill), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.solarContract = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["deal", DEALS], ["salesHow", SALES]]) if (k in f && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    for (const k of ["cancelDays", "responseDays"]) if (k in f) { const n = Number(f[k]); if (!Number.isInteger(n) || n < 1 || n > 365) return { error: `${k} is a whole number of days.` }; t[k] = n; }
    if ("problems" in f) {
      if (!f.problems || typeof f.problems !== "object") return { error: "problems is an object of true/false." };
      for (const [k, v] of Object.entries(f.problems)) { if (!PROBLEMS[k]) return { error: `Problems are ${Object.keys(PROBLEMS).join(", ")}.` }; if (v) t.problems[k] = true; else delete t.problems[k]; }
    }
    for (const k of [...TEXT, ...DATES, "deal", "salesHow"]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addBill(caseData, f = {}) {
    if (!MONTH.test(str(f.month))) return { error: "month should be YYYY-MM." };
    const t = read(caseData);
    if (t.bills.some(x => x.month === str(f.month))) return { error: `${str(f.month)} is already listed.` };
    const x = bill({ id: `B${t.bills.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, month: f.month, utility: dollars(f.utility), payment: f.payment == null || str(f.payment) === "" ? t.monthly : dollars(f.payment), produced: f.produced, promised: f.promised });
    t.bills.push(x); t.bills.sort((a, b) => a.month.localeCompare(b.month)); save(caseData, t); return { item: x };
  }
  function updateBill(caseData, id, f = {}) {
    const t = read(caseData), x = t.bills.find(y => y.id === id);
    if (!x) return { error: `No bill ${id}.` };
    for (const k of ["utility", "payment"]) if (k in f) x[k] = dollars(f[k]);
    for (const k of ["produced", "promised"]) if (k in f) x[k] = kwh(f[k]);
    save(caseData, t); return { item: x };
  }
  function removeBill(caseData, id) { const t = read(caseData), n = t.bills.length; t.bills = t.bills.filter(x => x.id !== id); if (n === t.bills.length) return { error: `No bill ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData), n = t.bills.length;
    const cancelBy = t.signedOn && t.salesHow !== "store" && !t.cancelledOn ? CoolingOff().addBusinessDays(t.signedOn, t.cancelDays) : "";
    const withPromise = t.bills.filter(x => x.promised);
    const produced = withPromise.reduce((s, x) => s + x.produced, 0), promised = withPromise.reduce((s, x) => s + x.promised, 0);
    return { cancelBy, months: n, avgCost: n ? Math.round(t.bills.reduce((s, x) => s + x.utility + x.payment, 0) / n) : 0,
      productionPct: promised ? Math.round((produced / promised) * 100) : null, answerDue: t.demandSentOn && !t.answerOn ? addDays(t.demandSentOn, t.responseDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), P = t.problems, out = [];
    if (A.cancelBy && today <= A.cancelBy) out.push(`You can likely cancel without penalty until midnight on ${A.cancelBy} (${t.cancelDays} business days for a sale made ${t.salesHow === "door" ? "at your home" : "by phone or online"}; some states give longer). Send the cancellation in writing and keep proof.`);
    if (A.cancelBy && today > A.cancelBy) out.push("The usual cancellation window has passed. If you were never given a written notice of your right to cancel, or the seller misled you, the right to cancel may still be open; say so in writing.");
    if (t.salesHow === "store") out.push("Sales made at the seller's place of business usually have no automatic cooling-off right; check the contract and state law.");
    if (P.notConnected) out.push("A system without permission to operate (PTO) from the utility can't legally run. Ask the installer in writing for the PTO status, the interconnection application date and who is responsible for the delay.");
    if (P.underproducing || (A.productionPct != null && A.productionPct < 90)) out.push(`${A.productionPct != null ? `The system made ${A.productionPct}% of the promised power over ${A.months} month${A.months === 1 ? "" : "s"}. ` : ""}Check the contract for a production guarantee and how it pays out; get the monitoring data.`);
    if (P.taxCredit) out.push("The federal solar tax credit only reduces taxes you owe; it isn't a check. A seller who promised a refund or rebate you can't get misrepresented the deal.");
    if (P.savings && t.promisedSavings) out.push(`You were promised about ${money(t.promisedSavings)} a month in savings. Compare your bills before and after; keep the sales materials and any texts.`);
    if (P.signature) out.push("If you didn't sign, or signed on a tablet without seeing the terms, ask the company and lender in writing for the complete signed contract and the e-signature audit trail (time, IP address, device).");
    if (P.lien || t.deal !== "cash") out.push("Solar loans and leases often record a fixture filing (UCC) or lien with the county, which can complicate selling or refinancing. Check the county records; see Lien on my home.");
    if (t.deal === "loan") out.push("If a seller-arranged loan financed it, the FTC Holder Rule often lets you raise your claims against the seller with the lender too (up to what you've paid). Dispute in writing with the lender and keep paying or ask about a pause while it's reviewed.");
    if (P.roof) out.push("For roof damage, photograph it, get an independent roofer's written estimate and notify the installer and its insurer in writing; check whether your homeowner's policy applies.");
    if (A.answerDue && today > A.answerDue) out.push(`No answer to your demand by ${A.answerDue}: complain to the state contractor license board, your attorney general and the CFPB (for the loan).`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address where the system is or was to be installed]<br>[phone, email]`);
  const problemList = t => { const keys = Object.keys(t.problems); return keys.length ? `<ol>${keys.map(k => `<li>${esc(PROBLEMS[k])}</li>`).join("")}</ol>` : p("[describe each problem]"); };
  function cancelHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.company) || "[solar company]"}${t.lender ? `; copy to ${esc(t.lender)}` : ""}`)
      + p("NOTICE OF CANCELLATION") + p(`I cancel the ${esc(DEALS[t.deal].toLowerCase())} agreement I signed${t.signedOn ? ` on ${longDate(t.signedOn)}` : ""}${t.price ? ` (price ${money(t.price)})` : ""}.`)
      + p("Please return any payments and any papers I signed within 10 business days, cancel any loan or financing and any filing or lien recorded against my home, and do not begin or continue any work. Tell me how and when you will remove anything already delivered.")
      + sign(name);
  }
  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.company) || "[solar company]"}`) + p(`Re: Solar agreement${t.signedOn ? ` signed ${longDate(t.signedOn)}` : ""}`)
      + p("The system has these problems:") + problemList(t)
      + (A.productionPct != null ? p(`Over ${A.months} month${A.months === 1 ? "" : "s"}, the system produced ${A.productionPct}% of the power you promised.`) : "")
      + (t.promisedSavings ? p(`Your representative promised savings of about ${money(t.promisedSavings)} a month. ${A.avgCost ? `My average monthly cost (utility bill plus solar payment) is ${money(A.avgCost)}.` : ""}`) : "")
      + p(`Please fix every problem within ${t.responseDays} days, or cancel the agreement, remove the system, repair the roof, release any lien or filing and refund what I've paid. Please respond in writing.`)
      + sign(name);
  }
  function lenderHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.lender) || "[lender or leasing company]"}`) + p(`Re: Financing for a solar system sold by ${esc(t.company) || "[company]"}`)
      + p("I dispute this account. The seller did not deliver what it promised:") + problemList(t)
      + p("Under the FTC Holder Rule (16 C.F.R. § 433.2), where it applies, I may assert these claims and defenses against you. Please investigate, send me a copy of the signed loan or lease and the electronic signature records, and tell me in writing whether payments can be paused while this is resolved. Please don't report the account as delinquent while it is in dispute.")
      + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.cancelBy) out.push({ id: "slr-cancel", type: "deadline", kind: "solar-contract", title: "Last day to cancel the solar contract (midnight)", due: A.cancelBy, rule: `${t.cancelDays} business days after signing`, steps: ["Send the cancellation in writing and keep proof."], servedOn: t.signedOn, method: "", count: 1, done: false });
    if (A.answerDue) out.push({ id: "slr-answer", type: "deadline", kind: "solar-contract", title: `${t.company || "Solar company"}: answer to the demand`, due: A.answerDue, rule: `${t.responseDays} days after the demand`, steps: ["If no answer, file complaints."], servedOn: t.demandSentOn, method: "", count: 1, done: false });
    return out;
  }

  return { DEALS, SALES, PROBLEMS, TAG, read, set, addBill, updateBill, removeBill, attachDocs, analysis, warnings, cancelHtml, demandHtml, lenderHtml, deadlineEntries, money };
});
