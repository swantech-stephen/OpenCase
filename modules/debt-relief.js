// Debt relief company fees (#1022): debt settlement companies may not take fees before they settle a debt and the
// customer makes a payment under that settlement (FTC Telemarketing Sales Rule, 16 CFR 310.4(a)(5)), and each fee must
// match the contract; the customer owns the money in the dedicated account and can withdraw it when they cancel. Credit
// repair companies may not charge before the work is fully done and must allow 3 business days to cancel (Credit Repair
// Organizations Act, 15 U.S.C. 1679b and 1679e). Keeps the company and contract, each enrolled debt (D1..) with its
// settlement or lawsuit, each fee (F1..), the dedicated account balance and cancellation, and documents (exhibits).
// Flags fees taken too early, fees above the contract, debts sued on while enrolled and funds not released. Drafts a
// cancellation and refund demand, an account release request and an FTC and attorney general complaint.
//
//   caseData.debtRelief = { company, kind, signedOn, feePct, doneOn, canceledOn, accountHolder, balance, releaseAskedOn,
//     debts: [{ id, creditor, enrolled, status, settledOn, settledFor, suedOn }], fees: [{ id, date, amount, debt }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.DebtRelief) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DebtRelief = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const addBusinessDays = (d, n) => { let x = d; while (n > 0) { x = addDays(x, 1); const w = new Date(`${x}T12:00:00Z`).getUTCDay(); if (w !== 0 && w !== 6) n--; } return x; };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const pct = v => { const n = Number(str(v).replace(/%/g, "")); return Number.isFinite(n) && n > 0 && n <= 100 ? Math.round(n * 100) / 100 : 0; };

  const KINDS = { settlement: "Debt settlement", repair: "Credit repair" };
  const DEBT_STATUS = { enrolled: "Enrolled, not settled", settled: "Settled", sued: "Creditor sued", dropped: "Dropped from program" };
  const RELEASE_DAYS = 7, CANCEL_DAYS = 3;
  const TAG = "debt-relief";
  const DATES = ["signedOn", "doneOn", "canceledOn", "releaseAskedOn"];

  function read(caseData) {
    const t = caseData && caseData.debtRelief && typeof caseData.debtRelief === "object" ? caseData.debtRelief : {};
    return { company: str(t.company), kind: KINDS[t.kind] ? t.kind : "settlement", signedOn: date(t.signedOn), feePct: pct(t.feePct), doneOn: date(t.doneOn), canceledOn: date(t.canceledOn),
      accountHolder: str(t.accountHolder), balance: stored(t.balance), releaseAskedOn: date(t.releaseAskedOn),
      debts: (Array.isArray(t.debts) ? t.debts : []).filter(x => x && x.id).map(x => ({ id: str(x.id), creditor: str(x.creditor), enrolled: stored(x.enrolled), status: DEBT_STATUS[x.status] ? x.status : "enrolled",
        settledOn: date(x.settledOn), settledFor: stored(x.settledFor), suedOn: date(x.suedOn) })),
      fees: (Array.isArray(t.fees) ? t.fees : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), amount: stored(x.amount), debt: str(x.debt) }))
        .sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || a.id.localeCompare(b.id, undefined, { numeric: true })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.debtRelief = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("kind" in f && str(f.kind) && !KINDS[f.kind]) return { error: "kind is settlement or repair." };
    if ("feePct" in f && str(f.feePct) !== "" && !pct(f.feePct)) return { error: "feePct is the contract's fee percent, like 25." };
    for (const k of ["company", "accountHolder", ...DATES]) if (k in f) t[k] = str(f[k]);
    if ("kind" in f) t.kind = str(f.kind) || "settlement";
    if ("feePct" in f) t.feePct = pct(f.feePct);
    if ("balance" in f) t.balance = dollars(f.balance);
    return { record: save(caseData, t) };
  }
  function checkDebt(f) {
    for (const k of ["settledOn", "suedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("status" in f && str(f.status) && !DEBT_STATUS[f.status]) return `status is one of ${Object.keys(DEBT_STATUS).join(", ")}.`;
    return "";
  }
  function applyDebt(x, f) {
    for (const k of ["creditor", "settledOn", "suedOn"]) if (k in f) x[k] = str(f[k]);
    for (const k of ["enrolled", "settledFor"]) if (k in f) x[k] = dollars(f[k]);
    if ("status" in f) x.status = str(f.status) || "enrolled";
    if (x.settledOn && x.status === "enrolled") x.status = "settled";
    if (x.suedOn && x.status === "enrolled") x.status = "sued";
  }
  function addDebt(caseData, f = {}) {
    const bad = checkDebt(f); if (bad) return { error: bad };
    if (!str(f.creditor)) return { error: "Enter the creditor." };
    const t = read(caseData), x = { id: nextId(t.debts, "D"), creditor: "", enrolled: 0, status: "enrolled", settledOn: "", settledFor: 0, suedOn: "" };
    applyDebt(x, f); t.debts.push(x); save(caseData, t); return { item: x };
  }
  function updateDebt(caseData, id, f = {}) {
    const bad = checkDebt(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.debts.find(y => y.id === id); if (!x) return { error: `No debt ${id}.` };
    applyDebt(x, f); save(caseData, t); return { item: x };
  }
  function addFee(caseData, f = {}) {
    if (!str(f.date) || !ISO.test(str(f.date))) return { error: "Enter the fee date as YYYY-MM-DD." };
    if (!dollars(f.amount)) return { error: "Enter the fee amount." };
    const t = read(caseData);
    if (str(f.debt) && !t.debts.some(d => d.id === str(f.debt))) return { error: `No debt ${str(f.debt)}.` };
    const x = { id: nextId(t.fees, "F"), date: str(f.date), amount: dollars(f.amount), debt: str(f.debt) };
    t.fees.push(x); save(caseData, t); return { item: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.debts.length + t.fees.length;
    t.debts = t.debts.filter(y => y.id !== id); t.fees = t.fees.filter(y => y.id !== id);
    if (t.debts.length + t.fees.length === n) return { error: `No ${id}.` };
    t.fees = t.fees.map(x => (x.debt === id ? { ...x, debt: "" } : x));
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), debt = id => t.debts.find(d => d.id === id);
    const firstSettled = t.debts.filter(d => d.settledOn).map(d => d.settledOn).sort()[0] || "";
    // A fee is early when it comes before the settlement it's for (or before any settlement, for an unlinked fee);
    // for credit repair, before the work was done.
    const early = t.fees.filter(f => {
      if (t.kind === "repair") return !t.doneOn || f.date < t.doneOn;
      const d = f.debt && debt(f.debt), on = d ? d.settledOn : firstSettled;
      return !on || f.date < on;
    }).map(f => f.id);
    const overContract = t.kind === "settlement" && t.feePct ? t.debts.filter(d => {
      const paid = t.fees.filter(f => f.debt === d.id).reduce((s, f) => s + f.amount, 0);
      return paid > Math.round(d.enrolled * t.feePct / 100) + 100;
    }).map(d => d.id) : [];
    const releaseBy = t.canceledOn ? addBusinessDays(t.releaseAskedOn > t.canceledOn ? t.releaseAskedOn : t.canceledOn, RELEASE_DAYS) : "";
    const total = t.fees.reduce((s, f) => s + f.amount, 0), earlyTotal = t.fees.filter(f => early.includes(f.id)).reduce((s, f) => s + f.amount, 0);
    return { early, earlyTotal, total, overContract, sued: t.debts.filter(d => d.status === "sued").map(d => d.id),
      enrolled: t.debts.reduce((s, d) => s + d.enrolled, 0), settled: t.debts.filter(d => d.status === "settled").length,
      releaseBy, fundsHeld: !!t.canceledOn && t.balance > 0 && today > releaseBy,
      cancelBy: t.kind === "repair" && t.signedOn ? addBusinessDays(t.signedOn, CANCEL_DAYS) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.company) out.push("Enter the company, what it is (debt settlement or credit repair), the date you signed and the fee in your contract.");
    if (A.early.length) out.push(t.kind === "repair"
      ? `${A.early.join(", ")}: fees taken before the credit repair work was done (${money(A.earlyTotal)}). Credit repair companies generally can't charge until the work is complete; ask for a refund.`
      : `${A.early.join(", ")}: fees taken before the debt they're for was settled (${money(A.earlyTotal)}). Debt settlement companies generally can't collect a fee until a debt is settled and you've made a payment on it; ask for a refund.`);
    if (A.overContract.length) out.push(`${A.overContract.join(", ")}: fees above the ${t.feePct}% in your contract. Ask for the difference back.`);
    if (A.sued.length) out.push(`${A.sued.join(", ")}: the creditor sued while the debt was enrolled. Answer the lawsuit by its deadline yourself; don't count on the company to. Open the Debt collection panel for the answer.`);
    if (A.fundsHeld) out.push(`The ${money(t.balance)} in your dedicated account hasn't been released ${RELEASE_DAYS} business days after you canceled. That money is yours; demand it from ${t.accountHolder || "the account provider"} in writing.`);
    if (A.cancelBy && today <= A.cancelBy) out.push(`You can cancel a credit repair contract for any reason until ${longDate(A.cancelBy)}.`);
    if (!t.canceledOn && (A.early.length || A.sued.length)) out.push("You can cancel the program and keep paying creditors directly or negotiate yourself; ask for the dedicated account balance back when you do.");
    out.push("Complaints go to the FTC (reportfraud.ftc.gov), the CFPB and your state attorney general, which licenses debt relief companies in many states.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email, program or account number]")}`);
  const feeLine = (t, f) => { const d = t.debts.find(x => x.id === f.debt); return `${longDate(f.date)}: ${money(f.amount)}${d ? ` for ${esc(d.creditor)}${d.settledOn ? ` (settled ${longDate(d.settledOn)})` : " (not settled)"}` : ""}`; };
  function cancelHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), early = t.fees.filter(f => A.early.includes(f.id));
    return p(longDate(today)) + p(`To: ${esc(t.company) || "[company]"}`) + p(`Re: Cancellation and refund demand: ${esc(KINDS[t.kind].toLowerCase())} contract${t.signedOn ? ` signed ${longDate(t.signedOn)}` : ""}`)
      + p("I cancel my contract effective today.")
      + (early.length ? p(`These fees were taken ${t.kind === "repair" ? "before the services were fully performed" : "before the debts they relate to were settled"}, and I ask for them back:`) + ul(early.map(f => feeLine(t, f))) + p(`Total: ${money(A.earlyTotal)}.`) : "")
      + (A.overContract.length ? p(`Fees for ${A.overContract.map(id => esc(t.debts.find(d => d.id === id).creditor)).join(", ")} were more than the ${t.feePct}% my contract allows; refund the difference.`) : "")
      + p(`${t.kind === "settlement" ? "Release the full balance of my dedicated account to me, and " : ""}send me a complete accounting of every payment and fee within 14 days.`) + sign(name);
  }
  function releaseHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.accountHolder) || "[dedicated account provider]"}`) + p("Re: Release of my dedicated account funds")
      + p(`I ${t.canceledOn ? `canceled my program with ${esc(t.company) || "[company]"} on ${longDate(t.canceledOn)}` : `am canceling my program with ${esc(t.company) || "[company]"}`}. The money in this account is mine.`)
      + p(`Please send the full balance${t.balance ? ` (about ${money(t.balance)})` : ""} to me, minus only fees I owe the account provider, and close the account. Do not pay any further fees to ${esc(t.company) || "the company"}.`) + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p("To: Federal Trade Commission (reportfraud.ftc.gov) and State Attorney General, consumer protection") + p(`Re: ${esc(t.company) || "[company]"}: ${esc(KINDS[t.kind].toLowerCase())} fees`)
      + p(`I enrolled ${t.debts.length ? `${t.debts.length} debt${t.debts.length === 1 ? "" : "s"} totaling ${money(A.enrolled)}` : "my debts"}${t.signedOn ? ` on ${longDate(t.signedOn)}` : ""}. ${A.settled} ${A.settled === 1 ? "was" : "were"} settled. The company took ${money(A.total)} in fees.`)
      + ul([A.early.length && `${money(A.earlyTotal)} in fees taken ${t.kind === "repair" ? "before the work was done" : "before the debts were settled"}`, A.overContract.length && "fees above the contract rate", A.sued.length && `${A.sued.length} creditor lawsuit${A.sued.length === 1 ? "" : "s"} while enrolled`, A.fundsHeld && "my dedicated account funds were not released after I canceled"].filter(Boolean).map(esc).concat(A.early.length || A.overContract.length || A.sued.length || A.fundsHeld ? [] : ["[what happened]"]))
      + p("I ask for help getting my fees and account funds returned.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.cancelBy) out.push({ id: "drf-cancel", type: "deadline", kind: "debt-relief", title: `Last day to cancel the ${t.company || "credit repair"} contract for any reason`, due: A.cancelBy, rule: "3 business days after signing (15 U.S.C. 1679e)", steps: ["Cancel in writing if you want out."], servedOn: t.signedOn, method: "", count: 1, done: false });
    if (t.canceledOn && t.balance) out.push({ id: "drf-release", type: "deadline", kind: "debt-relief", title: `Dedicated account funds due back from ${t.accountHolder || "the account provider"}`, due: A.releaseBy, rule: `${RELEASE_DAYS} business days after cancellation (16 CFR 310.4(a)(5)(ii))`, steps: ["Demand the balance in writing; complain to the FTC and attorney general if it isn't sent."], servedOn: t.canceledOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, DEBT_STATUS, TAG, read, set, addDebt, updateDebt, addFee, remove, attachDocs, analysis, warnings, cancelHtml, releaseHtml, complaintHtml, deadlineEntries, money };
});
