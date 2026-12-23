// Court fines and fees (#830). Unpaid traffic or court debt can lead to a suspended license, a warrant or
// collections. Courts must ask about the ability to pay before jailing someone for not paying (Bearden v. Georgia,
// 461 U.S. 660 (1983)), and many offer payment plans, community service or a reduction. This keeps each case owed,
// payments made and what happens if unpaid; reads income, expenses and benefits from the Fee waiver numbers
// (caseData.feeWaiver, fee-waiver.js) so they're entered once; and drafts a request for a payment plan, community
// service or a reduction, an ability-to-pay statement and a license reinstatement request. Kept as:
//
//   caseData.courtDebt = { cases: [{ id, court, caseNumber, kind: traffic|misdemeanor|civil|other, owed (cents),
//     dueOn, hearingOn, consequence: license|warrant|collections|none, askedOn, result: ""|plan|service|reduced|waived|denied }],
//     payments: [{ id, caseId, on, amount (cents) }] }
//
// Pure logic with no DOM code, shared by the browser (window.CourtDebt) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CourtDebt = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const fw = () => (typeof module === "object" && module.exports ? require("./fee-waiver") : self.FeeWaiver);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const arr = v => (Array.isArray(v) ? v : []);

  const KINDS = { traffic: "Traffic ticket", misdemeanor: "Misdemeanor fine or fees", civil: "Civil judgment or court costs", other: "Other" };
  const CONSEQUENCES = { license: "License suspended or will be", warrant: "Warrant or failure-to-pay notice", collections: "Sent to collections", none: "Nothing yet" };
  const RESULTS = { "": "Not asked yet", plan: "Payment plan", service: "Community service", reduced: "Reduced", waived: "Waived", denied: "Denied" };
  const CASE_FIELDS = ["court", "caseNumber", "kind", "dueOn", "hearingOn", "consequence", "askedOn", "result"];
  const CASE_DATES = ["dueOn", "hearingOn", "askedOn"];

  function read(caseData) {
    const t = caseData && caseData.courtDebt && typeof caseData.courtDebt === "object" ? caseData.courtDebt : {};
    return { cases: arr(t.cases), payments: arr(t.payments) };
  }
  function store(caseData) {
    if (!caseData.courtDebt || typeof caseData.courtDebt !== "object") caseData.courtDebt = {};
    const t = caseData.courtDebt; t.cases = arr(t.cases); t.payments = arr(t.payments);
    return t;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function checkCase(f) {
    if (f.kind && !KINDS[f.kind]) return `Kind is one of: ${Object.keys(KINDS).join(", ")}.`;
    if (f.consequence && !CONSEQUENCES[f.consequence]) return `Consequence is one of: ${Object.keys(CONSEQUENCES).join(", ")}.`;
    if (f.result !== undefined && RESULTS[f.result] == null) return `Result is one of: ${Object.keys(RESULTS).filter(Boolean).join(", ")}.`;
    for (const k of CASE_DATES) if (f[k] && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if (f.owed !== undefined && Number.isNaN(cents(f.owed))) return "Amount owed should be a number.";
    return "";
  }
  function addCase(caseData, f = {}) {
    if (!str(f.court) && !str(f.caseNumber)) return { error: "Give the court or the case or ticket number." };
    const bad = checkCase(f);
    if (bad) return { error: bad };
    const t = store(caseData), c = { id: nextId(t.cases, "C"), owed: cents(f.owed), kind: "", consequence: "", result: "" };
    CASE_FIELDS.forEach(k => { if (f[k] !== undefined) c[k] = str(f[k]); });
    CASE_FIELDS.forEach(k => { if (c[k] === undefined) c[k] = ""; });
    t.cases.push(c);
    return { case: c };
  }
  function updateCase(caseData, id, f = {}) {
    const t = store(caseData), c = t.cases.find(x => x.id === id);
    if (!c) return { error: `No case ${id}.` };
    const bad = checkCase(f);
    if (bad) return { error: bad };
    CASE_FIELDS.forEach(k => { if (f[k] !== undefined) c[k] = str(f[k]); });
    if (f.owed !== undefined) c.owed = cents(f.owed);
    return { case: c };
  }
  function addPayment(caseData, f = {}) {
    const t = store(caseData);
    if (!t.cases.some(c => c.id === f.caseId)) return { error: "Pick which case the payment was for." };
    if (!ISO.test(str(f.on))) return { error: "Payment date should be YYYY-MM-DD." };
    const amount = cents(f.amount);
    if (Number.isNaN(amount) || amount <= 0) return { error: "Payment should be a number above 0." };
    const p = { id: nextId(t.payments, "P"), caseId: f.caseId, on: str(f.on), amount };
    t.payments.push(p); t.payments.sort((a, b) => a.on.localeCompare(b.on));
    return { payment: p };
  }
  function remove(caseData, list, id) {
    if (!["cases", "payments"].includes(list)) return false;
    const t = store(caseData), before = t[list].length;
    t[list] = t[list].filter(x => x.id !== id);
    if (list === "cases") t.payments = t.payments.filter(p => p.caseId !== id);
    return t[list].length !== before;
  }

  function balances(caseData) {
    const t = read(caseData);
    const rows = t.cases.map(c => { const paid = t.payments.filter(p => p.caseId === c.id).reduce((n, p) => n + p.amount, 0); return { ...c, paid, left: Math.max(0, c.owed - paid) }; });
    return { rows, owed: rows.reduce((n, r) => n + r.owed, 0), paid: rows.reduce((n, r) => n + r.paid, 0), left: rows.reduce((n, r) => n + r.left, 0) };
  }
  // Income, expenses and benefits come from the Fee waiver numbers (dollars there; cents here)
  function finances(caseData) {
    const F = fw(), f = caseData && caseData.feeWaiver;
    if (!F || !f || typeof f !== "object") return null;
    const n = F.numbers(f);
    if (!n.monthlyIncome && !n.monthlyExpenses && !n.benefits.length) return null;
    return { household: n.household, income: Math.round(n.monthlyIncome * 100), expenses: Math.round(n.monthlyExpenses * 100), left: Math.round(n.leftOver * 100), percentOfGuideline: n.percentOfGuideline, guidelineYear: n.guidelineYear, benefits: n.benefits };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const b = balances(caseData), fin = finances(caseData), out = [];
    if (!b.rows.length) out.push("Add each ticket or case you owe on.");
    b.rows.forEach(r => {
      const name = r.caseNumber || r.court;
      if (r.left && r.dueOn && r.dueOn < today && !r.askedOn) out.push(`${name}: ${money(r.left)} was due ${longDate(r.dueOn)}. Ask the court for a payment plan or another option now, before more penalties are added.`);
      else if (r.left && r.dueOn && !r.askedOn) out.push(`${name}: ${money(r.left)} due ${longDate(r.dueOn)}. If you can't pay it all, ask before the due date.`);
      if (r.consequence === "warrant") out.push(`${name}: there's a warrant or failure-to-pay notice. Many courts let you come in (or call the clerk) to ask for a new date or a payment plan; going in before you're picked up usually goes better.`);
      if (r.consequence === "license") out.push(`${name}: the license is suspended or will be. Ask the court whether a payment plan restores it, and what the DMV charges to reinstate. Don't drive while it's suspended.`);
      if (r.hearingOn && r.hearingOn >= today) out.push(`${name}: hearing ${longDate(r.hearingOn)}. Bring proof of income, bills and any benefit letters.`);
      if (r.result === "denied") out.push(`${name}: the request was denied. Ask whether you can ask again with more proof, or for a smaller monthly amount.`);
    });
    if (fin) {
      if (fin.benefits.length) out.push(`You receive ${fin.benefits.join(", ")}. Many courts treat needs-based benefits as proof you can't pay; bring the award letter.`);
      out.push(`Income is ${fin.percentOfGuideline}% of the ${fin.guidelineYear} poverty guideline for a household of ${fin.household}; ${fin.left < 0 ? `expenses are ${money(-fin.left)} more than income each month` : `${money(fin.left)} is left each month after expenses`}.`);
    } else out.push("Enter income, expenses and benefits in Fee waiver (once); the ability-to-pay statement uses them.");
    if (b.rows.length) out.push("A court must consider whether you were able to pay before jailing you for not paying (Bearden v. Georgia, 461 U.S. 660 (1983)). Many courts can also allow a payment plan, community service, or a reduction of fees. Check your state's rules and the court's options.");
    return out;
  }

  const finLines = fin => (fin ? `<li><strong>Household of ${fin.household}.</strong> Monthly income ${esc(money(fin.income))}; necessary expenses ${esc(money(fin.expenses))}; ${fin.left < 0 ? `short ${esc(money(-fin.left))} each month` : `${esc(money(fin.left))} left each month`}. That income is ${fin.percentOfGuideline}% of the ${fin.guidelineYear} federal poverty guideline.</li>${fin.benefits.length ? `<li><strong>Benefits:</strong> ${esc(fin.benefits.join(", "))} (award letters attached).</li>` : ""}` : "<li>[Household size, monthly income, necessary expenses, benefits received]</li>");
  function pick(caseData, id) { const b = balances(caseData); return id ? b.rows.find(r => r.id === id) : b.rows.find(r => r.left) || b.rows[0]; }

  function requestHtml(caseData, { id = "", name = "", ask = "plan", date = todayIso() } = {}) {
    const r = pick(caseData, id), fin = finances(caseData);
    const wants = { plan: `a payment plan of $[amount] a month`, service: "community service in place of the fines and fees", reduced: "a reduction or waiver of the fines and fees" }[ask] || "a payment plan";
    return `<p><strong>${esc(r ? r.court || "[Court]" : "[Court]")}</strong><br>Case or ticket no. ${esc(r ? r.caseNumber || "[number]" : "[number]")}</p>
<h2 style="text-align:center">Request to consider my ability to pay</h2>
<p>I, ${esc(name || "[Your name]")}, ask the court to consider my ability to pay and to allow ${wants}.</p>
<ol>
<li>I owe ${esc(r ? money(r.left) : "$[amount]")}${r && r.dueOn ? `, due ${esc(longDate(r.dueOn))}` : ""}${r && r.paid ? `. I have paid ${esc(money(r.paid))} so far` : ""}.</li>
${finLines(fin)}
<li>I can't pay the full amount without going without basic needs.${r && r.consequence === "license" ? " I need my license to get to work; I ask that it be restored while I pay." : ""}${r && r.consequence === "warrant" ? " I ask that any warrant for nonpayment be recalled." : ""}</li>
</ol>
<p>I declare that this is true and correct.</p>
<p>${esc(longDate(date))}<br><br>______________________________<br>${esc(name || "[Your name]")}</p>
<p><em>Many courts have their own form for this; use it if they do. Information, not legal advice.</em></p>`;
  }
  function statementHtml(caseData) {
    const b = balances(caseData), fin = finances(caseData);
    return `<h2>Ability-to-pay statement</h2>
<p><em>For the hearing or to attach to a request. Bring proof of each number.</em></p>
<ol>${finLines(fin)}
<li><strong>What I owe:</strong><ul>${b.rows.map(r => `<li>${esc(r.court || "")}${r.caseNumber ? ` no. ${esc(r.caseNumber)}` : ""}: ${esc(money(r.owed))}${r.paid ? `, paid ${esc(money(r.paid))}` : ""}, left ${esc(money(r.left))}${r.consequence && r.consequence !== "none" ? ` (${esc(CONSEQUENCES[r.consequence].toLowerCase())})` : ""}</li>`).join("") || "<li>[each case]</li>"}</ul>Total left: ${esc(money(b.left))}.</li>
<li><strong>What I can do:</strong> pay $[amount] a month, or [hours] of community service.</li>
<li><strong>Proof:</strong> pay stubs or no-income statement, benefit award letters, rent or mortgage, utility bills, payment receipts.</li>
</ol>
<p><em>Bearden v. Georgia, 461 U.S. 660 (1983). Information, not legal advice.</em></p>`;
  }
  function reinstatementHtml(caseData, { id = "", name = "", date = todayIso() } = {}) {
    const r = pick(caseData, id);
    return `<p>${esc(longDate(date))}</p><p>${esc(r ? r.court || "[Court clerk]" : "[Court clerk]")}</p>
<p><strong>Re: Case or ticket no. ${esc(r ? r.caseNumber || "[number]" : "[number]")}: license suspension for nonpayment</strong></p>
<p>My driver's license was suspended for not paying ${esc(r ? money(r.left) : "$[amount]")}. ${r && r.result === "plan" ? "I'm now on a payment plan." : "I'd like to set up a payment plan."} Please tell me whether the court will notify the DMV to lift the suspension${r && r.result === "plan" ? " now that I'm on a plan" : " once I'm on a plan"}, and what I need to bring.</p>
<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Driver's license number]<br>[Phone]</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    balances(caseData).rows.forEach(r => {
      const name = r.caseNumber || r.court;
      if (r.left && r.dueOn && r.dueOn >= today) out.push({ id: `cd-due-${r.id}`, type: "filing", kind: "court-debt", title: `${money(r.left)} due: ${name}`, due: r.dueOn, rule: "Ask for a payment plan before the due date if you can't pay", steps: [], servedOn: "", method: "", count: 1, done: false });
      if (r.hearingOn && r.hearingOn >= today) out.push({ id: `cd-hearing-${r.id}`, type: "filing", kind: "court-debt", title: `Ability-to-pay hearing: ${name}`, due: r.hearingOn, rule: "Bring proof of income, bills and benefits", steps: [], servedOn: "", method: "", count: 1, done: false });
    });
    return out;
  }

  return { KINDS, CONSEQUENCES, RESULTS, read, addCase, updateCase, addPayment, remove, balances, finances, warnings, requestHtml, statementHtml, reinstatementHtml, deadlineEntries, money };
});
