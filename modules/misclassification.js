// Worker misclassified as an independent contractor (#913). A company pays someone on a 1099 but treats them like an
// employee, which can cost them overtime, minimum wage, unemployment, workers' comp and the employer's half of Social
// Security and Medicare. This walks through the factors agencies look at (who controls the work, the money side, the
// relationship; the IRS common-law test and the Department of Labor's economic reality test), records pay and hours,
// and points to the routes: IRS Form SS-8 (a ruling) and Form 8919 (pay only the employee's share of Social Security and
// Medicare), a state labor agency or US DOL wage claim (the Fair Labor Standards Act: 2 years back, 3 if willful,
// 29 U.S.C. § 255), and an unemployment claim. Some states (for example California and Massachusetts) use a stricter
// "ABC" test. Kept as:
//
//   caseData.misclassification = { company, address, state, role, startedOn, endedOn, contract, notes, answers: { factorKey: "yes"|"no"|"" },
//     pay: [{ id, from, to, paid (cents), hours, expenses (cents) }], ss8SentOn, claimFiledOn }
//
// Pure logic with no DOM code, shared by the browser (window.Misclassification) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Misclassification = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addYears = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y + n, m - 1, dd)); if (x.getUTCMonth() !== m - 1) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  const id = () => Math.random().toString(36).slice(2, 10);

  // employee: the answer that leans toward employee. group: the IRS's three categories.
  const FACTORS = [
    { key: "howControlled", group: "Control", q: "Does the company tell you how to do the work (steps, scripts, methods), not just what result it wants?", employee: "yes" },
    { key: "schedule", group: "Control", q: "Does the company set your hours or shifts, or require you to be available at set times?", employee: "yes" },
    { key: "training", group: "Control", q: "Did the company train you in its way of doing the work?", employee: "yes" },
    { key: "evaluated", group: "Control", q: "Does the company supervise, review or discipline you like its employees?", employee: "yes" },
    { key: "tools", group: "Money", q: "Does the company provide the main tools, equipment, software or uniform?", employee: "yes" },
    { key: "ownExpenses", group: "Money", q: "Do you pay significant business expenses yourself without being repaid?", employee: "no" },
    { key: "profitLoss", group: "Money", q: "Can you make more profit or take a loss by how you run your work (setting prices, choosing jobs, hiring help)?", employee: "no" },
    { key: "paidByTime", group: "Money", q: "Are you paid by the hour, week or month rather than a set price per project?", employee: "yes" },
    { key: "otherClients", group: "Money", q: "Do you offer your services to the public or work for other clients too?", employee: "no" },
    { key: "ongoing", group: "Relationship", q: "Is the work ongoing with no end date, rather than one project?", employee: "yes" },
    { key: "coreWork", group: "Relationship", q: "Is your work a regular, central part of what the company does (a driver for a delivery company)?", employee: "yes" },
    { key: "ownBusiness", group: "Relationship", q: "Do you have your own business: a name, a license, insurance, ads or a website?", employee: "no" }
  ];
  const BY_KEY = Object.fromEntries(FACTORS.map(f => [f.key, f]));
  const MIN_WAGE = 725; // federal, cents per hour (29 U.S.C. § 206); many states are higher
  const DATES = ["startedOn", "endedOn", "ss8SentOn", "claimFiledOn"];
  const TEXT = ["company", "address", "role", "contract", "notes"];

  function read(caseData) {
    const t = caseData && caseData.misclassification && typeof caseData.misclassification === "object" ? caseData.misclassification : {};
    const a = t.answers && typeof t.answers === "object" ? t.answers : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), answers: {},
      pay: (Array.isArray(t.pay) ? t.pay : []).filter(x => x && typeof x === "object" && ISO.test(str(x.from)) && ISO.test(str(x.to))).map(x => ({ id: str(x.id), from: str(x.from), to: str(x.to), paid: amount(x.paid), hours: num(x.hours), expenses: amount(x.expenses) }))
        .sort((x, y) => x.from.localeCompare(y.from)) };
    FACTORS.forEach(f => { out.answers[f.key] = a[f.key] === "yes" || a[f.key] === "no" ? a[f.key] : ""; });
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.misclassification = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    return { record: save(caseData, t) };
  }
  /** answers: { key: "yes" | "no" | "" } */
  function answer(caseData, answers = {}) {
    const t = read(caseData);
    for (const [k, v] of Object.entries(answers || {})) {
      if (!BY_KEY[k]) return { error: `No question ${k}. Questions: ${FACTORS.map(f => f.key).join(", ")}.` };
      if (!["yes", "no", ""].includes(str(v))) return { error: `Answer ${k} with yes or no.` };
      t.answers[k] = str(v);
    }
    return { record: save(caseData, t) };
  }
  /** A pay period: { from, to, paid (dollars), hours, expenses (dollars) } */
  function addPay(caseData, f = {}) {
    if (!ISO.test(str(f.from)) || !ISO.test(str(f.to))) return { error: "Give the period's first and last days as YYYY-MM-DD." };
    if (str(f.to) < str(f.from)) return { error: "The period ends before it starts." };
    if (!dollars(f.paid)) return { error: "Give what you were paid for the period." };
    const t = read(caseData), x = { id: id(), from: str(f.from), to: str(f.to), paid: dollars(f.paid), hours: num(f.hours), expenses: dollars(f.expenses) };
    t.pay.push(x); save(caseData, t);
    return { pay: x };
  }
  function removePay(caseData, rid) {
    const t = read(caseData), n = t.pay.length;
    t.pay = t.pay.filter(x => x.id !== rid);
    if (t.pay.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** How the answers lean: counts per group, and a plain summary. Never a legal conclusion. */
  function lean(caseData) {
    const t = read(caseData), groups = {};
    let employee = 0, contractor = 0, answered = 0;
    FACTORS.forEach(f => {
      const a = t.answers[f.key]; groups[f.group] = groups[f.group] || { employee: 0, contractor: 0 };
      if (!a) return; answered++;
      if (a === f.employee) { employee++; groups[f.group].employee++; } else { contractor++; groups[f.group].contractor++; }
    });
    const summary = answered < 6 ? "Answer more questions to see how they lean."
      : employee >= contractor * 2 ? "Most answers point toward employee."
      : contractor >= employee * 2 ? "Most answers point toward independent contractor."
      : "The answers are mixed.";
    return { employee, contractor, answered, total: FACTORS.length, groups, summary };
  }
  /** Per period: hourly pay after expenses, and hours over 40 a week */
  function payCheck(caseData) {
    const t = read(caseData);
    return t.pay.map(x => {
      const days = Math.round((ms(x.to) - ms(x.from)) / 86400000) + 1, weeks = Math.max(1, days / 7);
      const net = Math.max(0, x.paid - x.expenses), hourly = x.hours ? Math.round(net / x.hours) : 0;
      return { ...x, net, hourly, belowMin: !!x.hours && hourly < MIN_WAGE, overtimeHours: x.hours && days <= 7 ? Math.max(0, x.hours - 40) : x.hours ? Math.max(0, Math.round((x.hours - 40 * weeks) * 100) / 100) : 0 };
    });
  }
  function dates(caseData) {
    const t = read(caseData), first = t.pay[0];
    return { flsaOldestBy: first ? addYears(first.to, 2) : "", flsaWillfulBy: first ? addYears(first.to, 3) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), L = lean(caseData), P = payCheck(caseData), d = dates(caseData), out = [];
    out.push(L.summary + " The agency or court decides; these questions only help you describe the work.");
    if (["CA", "MA", "NJ", "IL", "CT", "VT"].includes(t.state)) out.push(`${t.state} uses a stricter "ABC" test for some laws: you're presumed an employee unless the company shows you're free from its control, your work is outside its usual business, and you have your own independent business.`);
    const low = P.filter(x => x.belowMin).length, ot = P.reduce((s, x) => s + x.overtimeHours, 0);
    if (low) out.push(`${low} pay period${low === 1 ? "" : "s"} came out below the federal minimum wage after expenses ($7.25 an hour; many states are higher).`);
    if (ot) out.push(`About ${Math.round(ot * 10) / 10} hours over 40 a week with no overtime premium.`);
    if (d.flsaOldestBy) out.push(`Wage claims under federal law reach back 2 years (3 if willful) from when you file: the oldest period you listed stays in reach until about ${d.flsaOldestBy} (${d.flsaWillfulBy} if willful). Each week you wait, older pay drops out.`);
    out.push("Form SS-8 asks the IRS to decide your status (it can take 6 months or more). Meanwhile, Form 8919 lets you pay only the employee's share of Social Security and Medicare on these earnings (reason code G after you file an SS-8).");
    out.push("If the work ended, you can also apply for unemployment; the state decides whether you were an employee for that.");
    out.push("Retaliation for asking about your status or filing a claim is illegal under many laws; keep records of what happens after you ask.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const yn = a => (a === "yes" ? "Yes" : a === "no" ? "No" : "[not answered]");
  const payTable = P => (P.length ? `<table border="1" cellpadding="4" style="border-collapse: collapse;"><tr><th>Period</th><th>Paid</th><th>Hours</th><th>Expenses</th><th>Per hour after expenses</th></tr>${P.map(x => `<tr><td>${longDate(x.from)} – ${longDate(x.to)}</td><td>${money(x.paid)}</td><td>${x.hours || ""}</td><td>${x.expenses ? money(x.expenses) : ""}</td><td>${x.hourly ? money(x.hourly) : ""}</td></tr>`).join("")}</table>` : "");

  function ss8Html(caseData, { name = "" } = {}) {
    const t = read(caseData);
    const byGroup = g => `<ul>${FACTORS.filter(f => f.group === g).map(f => `<li>${esc(f.q)} <strong>${yn(t.answers[f.key])}</strong></li>`).join("")}</ul>`;
    return p("<strong>Worksheet for IRS Form SS-8 (Determination of Worker Status)</strong>")
      + p("Copy these into the form in your own words, adding examples. Attach the contract, pay records and any messages showing how the work was directed.")
      + `<ul><li>Worker: ${esc(name) || "[your name]"}</li><li>Firm: ${esc(t.company) || "[company]"}${t.address ? `, ${esc(t.address)}` : ""}</li><li>Work: ${esc(t.role) || "[what you do]"}</li><li>Dates: ${t.startedOn ? longDate(t.startedOn) : "[start]"} to ${t.endedOn ? longDate(t.endedOn) : "present"}</li><li>Written contract: ${esc(t.contract) || "[yes/no, what it says]"}</li></ul>`
      + p("Part II, behavioral control:") + byGroup("Control")
      + p("Part III, financial control:") + byGroup("Money")
      + p("Part IV, relationship of the worker and firm:") + byGroup("Relationship");
  }
  function agencyHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), P = payCheck(caseData), L = lean(caseData);
    return p("<strong>Summary for the state labor agency or the US Department of Labor</strong>")
      + `<ul><li>Worker: ${esc(name) || "[your name]"}</li><li>Company: ${esc(t.company) || "[company]"}${t.address ? `, ${esc(t.address)}` : ""}</li><li>Work: ${esc(t.role) || "[what you do]"}${t.startedOn ? `, since ${longDate(t.startedOn)}` : ""}${t.endedOn ? `, until ${longDate(t.endedOn)}` : ""}</li><li>Paid as: independent contractor (Form 1099)</li></ul>`
      + p("How the work is done:") + `<ul>${FACTORS.filter(f => t.answers[f.key]).map(f => `<li>${esc(f.q)} ${yn(t.answers[f.key])}</li>`).join("") || "<li>[Answer the questions]</li>"}</ul>`
      + p(`Of ${L.answered} questions answered, ${L.employee} point toward employee and ${L.contractor} toward contractor.`)
      + (P.length ? p("Pay and hours:") + payTable(P) : "")
      + p("I ask the agency to determine my status and recover any unpaid minimum wage and overtime.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.misclassification) return [];
    const t = read(caseData), d = dates(caseData), out = [];
    if (d.flsaOldestBy && d.flsaOldestBy >= today && !t.claimFiledOn) out.push({ id: "mcl-flsa", type: "filing", kind: "misclassification", title: `Oldest listed pay drops out of a federal wage claim${t.company ? `: ${t.company}` : ""}`, due: d.flsaOldestBy, rule: "2 years back from filing, 3 if willful (29 U.S.C. § 255)", steps: ["File a wage claim before this date to keep that period."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { FACTORS, MIN_WAGE, read, set, answer, addPay, removePay, lean, payCheck, dates, warnings, ss8Html, agencyHtml, deadlineEntries, money };
});
