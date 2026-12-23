// Buy now, pay later dispute (#1012): pay-in-four and similar plans (Affirm, Klarna, Afterpay, Zip, PayPal Pay in 4
// and others) keep charging installments and late fees for orders that never arrived, were returned, were charged
// twice or weren't the buyer's, while the merchant and the lender point at each other. Keeps each plan L1.. (lender,
// merchant, order, amount, number of installments and their spacing, the problem and its date, when the merchant and
// the lender were asked, what was paid and late fees), documents (exhibits), and flags installments charged after the
// problem, late fees during an open dispute and lender replies overdue. Drafts a dispute to the lender, a refund
// request to the merchant, a CFPB complaint and a card dispute for installments paid by card.
//
//   caseData.bnplDispute = { payWith, plans: [{ id, lender, merchant, order, amount, count, firstOn, every, problem,
//     problemOn, merchantOn, lenderOn, paid, lateFees, status }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.BnplDispute) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BnplDispute = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const PROBLEMS = { notArrived: "Never arrived", returned: "Returned", defective: "Defective or not as described", double: "Charged twice", unauthorized: "Not my purchase", canceled: "Order canceled", other: "Other" };
  const STATUS = { open: "Open", resolved: "Resolved" };
  const PAY_WITH = { debit: "Debit card", credit: "Credit card", bank: "Bank account", other: "Other" };
  const REPLY_DAYS = 30, CARD_DAYS = 60;
  const TAG = "bnpl-dispute";
  const FIELDS = ["lender", "merchant", "order", "firstOn", "problem", "problemOn", "merchantOn", "lenderOn", "status"];

  function read(caseData) {
    const t = caseData && caseData.bnplDispute && typeof caseData.bnplDispute === "object" ? caseData.bnplDispute : {};
    return { payWith: PAY_WITH[t.payWith] ? t.payWith : "",
      plans: (Array.isArray(t.plans) ? t.plans : []).filter(x => x && x.id).map(x => ({ id: str(x.id), lender: str(x.lender), merchant: str(x.merchant), order: str(x.order), amount: stored(x.amount),
        count: Number.isInteger(x.count) && x.count > 0 ? x.count : 4, firstOn: date(x.firstOn), every: Number.isInteger(x.every) && x.every > 0 ? x.every : 14,
        problem: PROBLEMS[x.problem] ? x.problem : "", problemOn: date(x.problemOn), merchantOn: date(x.merchantOn), lenderOn: date(x.lenderOn),
        paid: stored(x.paid), lateFees: stored(x.lateFees), status: STATUS[x.status] ? x.status : "open" })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.bnplDispute = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("payWith" in f && str(f.payWith) && !PAY_WITH[f.payWith]) return { error: `payWith is one of ${Object.keys(PAY_WITH).join(", ")}.` };
    if ("payWith" in f) t.payWith = str(f.payWith);
    return { record: save(caseData, t) };
  }
  function check(f) {
    for (const k of ["firstOn", "problemOn", "merchantOn", "lenderOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("problem" in f && str(f.problem) && !PROBLEMS[f.problem]) return `problem is one of ${Object.keys(PROBLEMS).join(", ")}.`;
    if ("status" in f && str(f.status) && !STATUS[f.status]) return "status is open or resolved.";
    if ("count" in f && str(f.count) !== "") { const n = Number(f.count); if (!Number.isInteger(n) || n < 1 || n > 60) return "count is the number of installments."; }
    if ("every" in f && str(f.every) !== "") { const n = Number(f.every); if (!Number.isInteger(n) || n < 1 || n > 92) return "every is the days between installments, like 14."; }
    return "";
  }
  function apply(x, f) {
    for (const k of FIELDS) if (k in f) x[k] = str(f[k]) || (k === "status" ? "open" : "");
    for (const k of ["amount", "paid", "lateFees"]) if (k in f) x[k] = dollars(f[k]);
    if ("count" in f) x.count = str(f.count) === "" ? 4 : Number(f.count);
    if ("every" in f) x.every = str(f.every) === "" ? 14 : Number(f.every);
  }
  function addPlan(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    if (!str(f.lender) && !str(f.merchant)) return { error: "Enter the lender or the merchant." };
    if (!dollars(f.amount)) return { error: "Enter the purchase amount." };
    const t = read(caseData), x = { id: `L${t.plans.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, lender: "", merchant: "", order: "", amount: 0, count: 4, firstOn: "", every: 14, problem: "", problemOn: "", merchantOn: "", lenderOn: "", paid: 0, lateFees: 0, status: "open" };
    apply(x, f); t.plans.push(x); save(caseData, t); return { item: x };
  }
  function updatePlan(caseData, id, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.plans.find(y => y.id === id); if (!x) return { error: `No plan ${id}.` };
    apply(x, f); save(caseData, t); return { item: x };
  }
  function removePlan(caseData, id) {
    const t = read(caseData), n = t.plans.length;
    t.plans = t.plans.filter(y => y.id !== id);
    if (t.plans.length === n) return { error: `No plan ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  /** The installment dates and amounts (the last one takes the rounding) */
  function installments(x) {
    if (!x.firstOn) return [];
    const each = Math.floor(x.amount / x.count);
    return Array.from({ length: x.count }, (_, i) => ({ n: i + 1, on: addDays(x.firstOn, i * x.every), amount: i === x.count - 1 ? x.amount - each * (x.count - 1) : each }));
  }
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.plans.map(x => {
      const all = installments(x), open = x.status === "open" && !!x.problem;
      const afterProblem = open && x.problemOn ? all.filter(i => i.on >= x.problemOn && i.on <= today) : [];
      const upcoming = all.filter(i => i.on > today);
      const disputed = open ? x.paid + x.lateFees : 0;
      return { id: x.id, installments: all, afterProblem: afterProblem.map(i => i.n), afterAmount: afterProblem.reduce((s, i) => s + i.amount, 0), next: open ? (upcoming[0] || null) : null,
        feesInDispute: open && !!x.lenderOn && x.lateFees > 0, replyBy: x.lenderOn ? addDays(x.lenderOn, REPLY_DAYS) : "", overdue: open && !!x.lenderOn && today > addDays(x.lenderOn, REPLY_DAYS), disputed };
    });
    return { rows, disputed: rows.reduce((s, r) => s + r.disputed, 0), afterProblem: rows.filter(r => r.afterProblem.length).map(r => r.id), feesInDispute: rows.filter(r => r.feesInDispute).map(r => r.id),
      overdue: rows.filter(r => r.overdue).map(r => r.id), noLender: t.plans.filter(x => x.status === "open" && x.problem && !x.lenderOn).map(x => x.id) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.plans.length) out.push("Add each plan: lender, merchant, order number, amount, number of installments and the first payment date; then what went wrong and when.");
    if (A.noLender.length) out.push(`${A.noLender.join(", ")}: open a dispute with the lender in its app or in writing, not only with the merchant. Most lenders pause payments while a dispute is open.`);
    if (A.afterProblem.length) out.push(`${A.afterProblem.join(", ")}: installments came due after the problem date. Ask the lender to pause the plan and refund any of those you paid.`);
    if (A.feesInDispute.length) out.push(`${A.feesInDispute.join(", ")}: late fees while a dispute is open. Ask the lender to reverse them.`);
    if (A.overdue.length) out.push(`${A.overdue.join(", ")}: no resolution ${REPLY_DAYS} days after your dispute. File a complaint with the CFPB (consumerfinance.gov/complaint) and your state attorney general.`);
    if (t.payWith === "credit") out.push(`Installments paid by credit card can also be disputed with the card issuer, usually within ${CARD_DAYS} days of the statement showing the charge.`);
    else if (t.payWith === "debit" || t.payWith === "bank") out.push("Installments taken from a bank account or debit card: an unauthorized or duplicate debit can be reported to your bank under its electronic transfer rules; do it quickly.");
    out.push("Keep paying anything you don't dispute, so the plan isn't sent to collections or reported late while this is worked out.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email, account email]")}`);
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  function planLine(x, r) {
    return `${esc(x.lender) || "[lender]"} plan for ${esc(x.merchant) || "[merchant]"}${x.order ? ` order ${esc(x.order)}` : ""}: ${money(x.amount)} in ${x.count} payments${x.problem ? `; ${esc(PROBLEMS[x.problem].toLowerCase())}${x.problemOn ? ` on ${longDate(x.problemOn)}` : ""}` : ""}; paid ${money(x.paid)}${x.lateFees ? `, late fees ${money(x.lateFees)}` : ""}${r && r.afterProblem.length ? `; installment${r.afterProblem.length === 1 ? "" : "s"} ${r.afterProblem.join(", ")} came due after the problem` : ""}`;
  }
  const pick = (t, id) => t.plans.filter(x => (id ? x.id === id : x.status === "open" && x.problem));
  function lenderHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = pick(t, id), lender = [...new Set(list.map(x => x.lender).filter(Boolean))].join(", ");
    return p(longDate(today)) + p(`To: ${esc(lender) || "[lender]"}, disputes`) + p("Re: Dispute of pay-later plan")
      + p("I dispute this plan:") + ul(list.length ? list.map(x => planLine(x, A.rows.find(r => r.id === x.id))) : ["[plan]"])
      + p("Please pause the payments while you look into this, reverse any late fees, refund what I paid for this order, and stop any reports to credit bureaus or collectors. Please answer in writing.") + sign(name);
  }
  function merchantHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = pick(t, id), merchant = [...new Set(list.map(x => x.merchant).filter(Boolean))].join(", ");
    return p(longDate(today)) + p(`To: ${esc(merchant) || "[merchant]"}, customer service`) + p("Re: Refund to my pay-later plan")
      + ul(list.length ? list.map(x => planLine(x, A.rows.find(r => r.id === x.id))) : ["[order]"])
      + p("Please issue the refund to the pay-later lender so the plan is closed, and send me written confirmation with the refund date and amount.") + sign(name);
  }
  function cfpbHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = pick(t, id);
    return p(longDate(today)) + p("To: Consumer Financial Protection Bureau (consumerfinance.gov/complaint)") + p("Re: Buy now, pay later dispute not resolved")
      + ul(list.length ? list.map(x => `${planLine(x, A.rows.find(r => r.id === x.id))}${x.merchantOn ? `; asked the merchant ${longDate(x.merchantOn)}` : ""}${x.lenderOn ? `; disputed with the lender ${longDate(x.lenderOn)}` : ""}`) : ["[plan]"])
      + p("I ask that the lender investigate, refund the payments and fees for this order, and correct any credit reporting.") + sign(name);
  }
  function cardHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = pick(t, id);
    return p(longDate(today)) + p(`To: ${t.payWith === "credit" ? "Credit card issuer" : "Bank"}, disputes`) + p("Re: Dispute of pay-later installment charges")
      + p("These installments were charged to my account for a purchase I am disputing:") + ul(list.length ? list.map(x => planLine(x, A.rows.find(r => r.id === x.id))) : ["[charges]"])
      + p(`${list.some(x => x.lenderOn) ? "I disputed with the lender first and it has not resolved it. " : ""}Please reverse the charges listed on my statement and investigate.`) + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    for (const x of t.plans) {
      const r = A.rows.find(y => y.id === x.id);
      if (r.next) out.push({ id: `bnp-${x.id}-next`, type: "deadline", kind: "bnpl-dispute", title: `Next installment on disputed ${x.lender || "pay-later"} plan`, due: r.next.on, rule: "Plan schedule", steps: ["Ask the lender to pause payments before this date, or pay to avoid a late fee."], servedOn: x.firstOn, method: "", count: 1, done: false });
      if (x.status === "open" && x.lenderOn) out.push({ id: `bnp-${x.id}-reply`, type: "deadline", kind: "bnpl-dispute", title: `${x.lender || "Lender"} dispute answer expected`, due: r.replyBy, rule: `${REPLY_DAYS} days after the dispute`, steps: ["If unresolved, file with the CFPB."], servedOn: x.lenderOn, method: "", count: 1, done: false });
    }
    return out;
  }

  return { PROBLEMS, STATUS, PAY_WITH, TAG, read, set, addPlan, updatePlan, removePlan, attachDocs, installments, analysis, warnings, lenderHtml, merchantHtml, cfpbHtml, cardHtml, deadlineEntries, money };
});
