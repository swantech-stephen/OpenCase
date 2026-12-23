// Benefit overpayment (#828). Social Security, SSI, unemployment and SNAP send notices saying a benefit was overpaid
// and must be repaid, often by cutting future checks. There are two separate paths: dispute that there was an
// overpayment (reconsideration or appeal), or ask that it be waived because it wasn't your fault and repaying would be
// a hardship. A third: ask to repay at a lower rate. This keeps each notice, a fault checklist and a household budget,
// computes the windows from the notice date and drafts the requests. Kept as:
//
//   caseData.overpayment = { program: SSA|SSI|UI|SNAP|OTHER, noticeOn, amount (cents), periodFrom, periodTo, reason,
//     collection: withholding|bill|offset, withheldMonthly (cents), appealDays, reportedChange: yes|no|na, reportedOn,
//     reportedHow, appealFiledOn, waiverFiledOn, rateFiledOn, budget: [{ id, kind: income|expense, label, amount (cents) }] }
//
// Pure logic with no DOM code, shared by the browser (window.Overpayment) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Overpayment = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const arr = v => (Array.isArray(v) ? v : []);

  // stopDays: ask within this many days to stop or delay collection while it's decided. mailDays: days added for mail.
  const PROGRAMS = {
    SSA: { name: "Social Security (retirement, disability, survivors)", agency: "Social Security Administration", appealDays: 60, stopDays: 30, mailDays: 5,
      forms: { appeal: "SSA-561 (Request for Reconsideration)", waiver: "SSA-632 (Request for Waiver of Overpayment Recovery)", rate: "SSA-634 (Request for Change in Overpayment Recovery Rate)" },
      law: "20 C.F.R. §§ 404.506–404.512 (waiver), 404.909 (reconsideration)", waiverAnyTime: true,
      standard: "not at fault, and repaying would defeat the purpose of the program (you need the money for ordinary living expenses) or be against equity and good conscience" },
    SSI: { name: "SSI (Supplemental Security Income)", agency: "Social Security Administration", appealDays: 60, stopDays: 10, mailDays: 5,
      forms: { appeal: "SSA-561 (Request for Reconsideration)", waiver: "SSA-632 (Request for Waiver of Overpayment Recovery)", rate: "SSA-634 (Request for Change in Overpayment Recovery Rate)" },
      law: "20 C.F.R. §§ 416.550–416.556 (waiver), 416.1336 (benefits continue if you appeal within 10 days), 416.1409 (reconsideration)", waiverAnyTime: true,
      standard: "not at fault, and repaying would defeat the purpose of the program, be against equity and good conscience, or impede administration (small amounts)" },
    UI: { name: "Unemployment insurance", agency: "the state unemployment agency", appealDays: 0, stopDays: 0, mailDays: 0,
      forms: { appeal: "the appeal form or letter named on the notice", waiver: "the state's waiver request, if it has one", rate: "a repayment plan request" },
      law: "the state's unemployment law (many states allow a waiver when the overpayment wasn't your fault)", waiverAnyTime: false,
      standard: "set by the state; often not at fault and repayment would be against equity and good conscience" },
    SNAP: { name: "SNAP (food stamps)", agency: "the state SNAP agency", appealDays: 90, stopDays: 0, mailDays: 0,
      forms: { appeal: "a fair hearing request", waiver: "a request to compromise (reduce) the claim", rate: "a repayment agreement" },
      law: "7 C.F.R. §§ 273.15(g) (90 days to ask for a hearing), 273.18(e)(7) (compromise)", waiverAnyTime: false,
      standard: "SNAP claims are rarely waived, but the state can compromise (reduce) a claim the household can't pay within 3 years" },
    OTHER: { name: "Another program", agency: "the agency", appealDays: 0, stopDays: 0, mailDays: 0,
      forms: { appeal: "the appeal named on the notice", waiver: "a waiver request", rate: "a repayment plan request" },
      law: "the program's rules", waiverAnyTime: false, standard: "check the program's rules" }
  };
  const COLLECTION = { withholding: "Taken out of my checks", bill: "Billed to me", offset: "Tax refund or other offset" };
  const TEXT = ["reason", "reportedHow"];
  const DATES = ["noticeOn", "periodFrom", "periodTo", "reportedOn", "appealFiledOn", "waiverFiledOn", "rateFiledOn"];

  function read(caseData) {
    const t = caseData && caseData.overpayment && typeof caseData.overpayment === "object" ? caseData.overpayment : {};
    const out = { program: PROGRAMS[t.program] ? t.program : "", collection: COLLECTION[t.collection] ? t.collection : "",
      reportedChange: ["yes", "no", "na"].includes(t.reportedChange) ? t.reportedChange : "",
      amount: Number(t.amount) || 0, withheldMonthly: Number(t.withheldMonthly) || 0, appealDays: Number(t.appealDays) || 0, budget: arr(t.budget) };
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  function store(caseData) {
    if (!caseData.overpayment || typeof caseData.overpayment !== "object") caseData.overpayment = {};
    const t = caseData.overpayment; t.budget = arr(t.budget);
    return t;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    if (f.program && !PROGRAMS[f.program]) return { error: `Program is one of: ${Object.keys(PROGRAMS).join(", ")}.` };
    if (f.collection && !COLLECTION[f.collection]) return { error: `Collection is one of: ${Object.keys(COLLECTION).join(", ")}.` };
    if (f.reportedChange && !["yes", "no", "na"].includes(f.reportedChange)) return { error: "Reported the change: yes, no or na." };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const num = {};
    for (const k of ["amount", "withheldMonthly"]) if (f[k] !== undefined) { num[k] = cents(f[k]); if (Number.isNaN(num[k])) return { error: `${k} should be a number.` }; }
    if (f.appealDays !== undefined && f.appealDays !== "") { const n = Number(f.appealDays); if (!Number.isInteger(n) || n < 1 || n > 365) return { error: "Appeal days should be a whole number of days from the notice." }; num.appealDays = n; }
    else if (f.appealDays === "") num.appealDays = 0;
    const t = store(caseData);
    for (const k of TEXT.concat(DATES, ["program", "collection", "reportedChange"])) if (f[k] !== undefined) t[k] = str(f[k]);
    Object.assign(t, num);
    return { overpayment: read(caseData) };
  }
  function addBudget(caseData, f = {}) {
    if (!["income", "expense"].includes(f.kind)) return { error: "Budget line kind is income or expense." };
    if (!str(f.label)) return { error: "Name the budget line (for example Rent or Social Security)." };
    const amount = cents(f.amount);
    if (Number.isNaN(amount) || amount <= 0) return { error: "Monthly amount should be a number above 0." };
    const t = store(caseData), b = { id: nextId(t.budget, "B"), kind: f.kind, label: str(f.label), amount };
    t.budget.push(b);
    return { line: b };
  }
  function removeBudget(caseData, id) {
    const t = store(caseData), before = t.budget.length;
    t.budget = t.budget.filter(b => b.id !== id);
    return t.budget.length !== before;
  }

  function budget(caseData) {
    const t = read(caseData);
    const income = t.budget.filter(b => b.kind === "income").reduce((n, b) => n + b.amount, 0);
    const expenses = t.budget.filter(b => b.kind === "expense").reduce((n, b) => n + b.amount, 0);
    return { income, expenses, left: income - expenses, monthsToRepay: t.withheldMonthly && t.amount ? Math.ceil(t.amount / t.withheldMonthly) : 0 };
  }
  // The appeal window comes from the program default or the number of days the notice gives (appealDays), which wins.
  function dates(caseData) {
    const t = read(caseData), p = PROGRAMS[t.program];
    if (!p || !t.noticeOn) return { received: "", stopBy: "", appealBy: "" };
    const received = addDays(t.noticeOn, p.mailDays), days = t.appealDays || p.appealDays;
    return { received, stopBy: p.stopDays ? addDays(received, p.stopDays) : "", appealBy: days ? addDays(received, days) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), p = PROGRAMS[t.program], d = dates(caseData), b = budget(caseData), out = [];
    if (!t.program) out.push("Pick the program that says you were overpaid.");
    if (!t.noticeOn) out.push("Enter the date on the overpayment notice; the deadlines count from it.");
    if (p && t.noticeOn) {
      if (!d.appealBy) out.push("Enter how many days the notice gives you to appeal; this program's deadline is set by the notice or the state.");
      if (d.stopBy && !t.appealFiledOn && !t.waiverFiledOn) out.push(d.stopBy >= today ? `Ask by ${longDate(d.stopBy)} (${p.stopDays} days after you got the notice) so collection generally doesn't start while your request is decided.` : `The ${p.stopDays}-day window to keep collection from starting (${longDate(d.stopBy)}) has passed; you can still ask, and ask that collection stop while it's decided.`);
      if (d.appealBy && !t.appealFiledOn) out.push(d.appealBy >= today ? `To dispute the overpayment itself (the amount, or that there was one), appeal by ${longDate(d.appealBy)} using ${p.forms.appeal}.` : `The appeal date ${longDate(d.appealBy)} has passed. Ask whether late appeals are accepted for good cause, and note why it was late.${p.waiverAnyTime ? " A waiver can still be asked for at any time." : ""}`);
      if (!t.waiverFiledOn) out.push(`A waiver is separate from an appeal: you agree it was overpaid but ask not to repay. Standard: ${p.standard}. Form: ${p.forms.waiver}.${p.waiverAnyTime ? " It can be asked for at any time, even after repayment starts." : ""}`);
      if (t.appealFiledOn && t.waiverFiledOn) out.push("You've asked for both an appeal and a waiver. That's allowed; keep copies of both and of each decision.");
    }
    if (t.reportedChange === "no") out.push("You marked that the change wasn't reported. Write down why (you didn't know it mattered, you were told it didn't, illness, a language barrier); fault turns on what you knew and could do.");
    if (t.reportedChange === "yes" && !t.reportedOn) out.push("Add when and how you reported the change; proof you reported it is the strongest point for being without fault.");
    if (t.reportedChange === "yes" && t.reportedOn && !t.reportedHow) out.push("How did you report it (phone, office visit, letter, online)? Add any confirmation number or the name of the person.");
    if (b.income || b.expenses) out.push(b.left <= 0 ? `The budget shows ${money(-b.left)} more going out than coming in each month; that supports hardship.` : `The budget shows ${money(b.left)} left each month. Make sure every regular expense is listed (food, utilities, phone, transportation, medicine).`);
    else if (p) out.push("List monthly income and expenses; a waiver or a lower repayment rate depends on them.");
    if (t.collection === "withholding" && t.withheldMonthly && b.income && b.left < t.withheldMonthly) out.push(`${money(t.withheldMonthly)} a month is being taken. If you can't meet expenses, ask for a lower rate (${p ? p.forms.rate : "a lower repayment rate"}).`);
    if (b.monthsToRepay) out.push(`At ${money(t.withheldMonthly)} a month, ${money(t.amount)} takes about ${b.monthsToRepay} months to repay.`);
    if (t.program === "SNAP") out.push("For a SNAP fair hearing, the Benefits hearing tool tracks the hearing itself.");
    if (p) out.push(`To check: ${p.law}. The notice controls the dates.`);
    return out;
  }

  const header = (t, p, name, date) => `<p>${esc(longDate(date))}</p><p>${esc(p ? p.agency : "[Agency]")}</p>
<p><strong>Re: Overpayment notice dated ${esc(longDate(t.noticeOn) || "[date]")}${t.amount ? `, ${esc(money(t.amount))}` : ""}${t.periodFrom ? `, period ${esc(longDate(t.periodFrom))}${t.periodTo ? ` to ${esc(longDate(t.periodTo))}` : ""}` : ""}</strong><br>${esc(name || "[Your name]")}, [claim or Social Security number]</p>`;
  function appealHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), p = PROGRAMS[t.program];
    return `${header(t, p, name, date)}
<p>I disagree with the overpayment decision and ask for ${t.program === "SNAP" ? "a fair hearing" : "reconsideration"}${p ? `, using ${esc(p.forms.appeal)}` : ""}.</p>
<p>I disagree because: [the amount is wrong / I was entitled to the payments / the income or change was counted for the wrong months]${t.reason ? `. The notice says the reason is: ${esc(t.reason)}` : ""}.</p>
${t.reportedChange === "yes" ? `<p>I reported the change${t.reportedOn ? ` on ${esc(longDate(t.reportedOn))}` : ""}${t.reportedHow ? ` by ${esc(t.reportedHow)}` : ""}.</p>` : ""}
<p>Please do not collect while this is decided, and send me a copy of my file and how the overpayment was computed.</p>
<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address]<br>[Phone]</p>`;
  }
  function waiverOutlineHtml(caseData) {
    const t = read(caseData), p = PROGRAMS[t.program] || PROGRAMS.OTHER, b = budget(caseData);
    const lines = kind => t.budget.filter(x => x.kind === kind).map(x => `<li>${esc(x.label)}: ${esc(money(x.amount))}</li>`).join("") || "<li>[add]</li>";
    return `<h2>Outline: request to waive an overpayment</h2>
<p><em>Use ${esc(p.forms.waiver)}. This outline organizes the answers it asks for.</em></p>
<ol>
<li><strong>The notice:</strong> dated ${esc(longDate(t.noticeOn) || "[date]")}, ${esc(t.amount ? money(t.amount) : "[amount]")}${t.reason ? `; reason given: ${esc(t.reason)}` : ""}.</li>
<li><strong>Why it wasn't my fault:</strong> ${t.reportedChange === "yes" ? `I reported the change${t.reportedOn ? ` on ${esc(longDate(t.reportedOn))}` : ""}${t.reportedHow ? ` by ${esc(t.reportedHow)}` : ""}; the agency didn't adjust the payments.` : t.reportedChange === "na" ? "There was no change for me to report; the error was the agency's." : "[what you knew, what you were told, why you believed the payments were correct]"}</li>
<li><strong>Why repaying is a hardship:</strong> monthly income ${esc(money(b.income))}, expenses ${esc(money(b.expenses))}, ${b.left <= 0 ? `short ${esc(money(-b.left))}` : `${esc(money(b.left))} left`}.
<ul><li><em>Income</em><ul>${lines("income")}</ul></li><li><em>Expenses</em><ul>${lines("expense")}</ul></li></ul></li>
<li><strong>Other reasons it would be unfair:</strong> [you relied on the payments to your detriment, gave up other income, etc.]</li>
<li><strong>Proof to attach:</strong> the notice, proof of reporting, bank statements, bills, rent or mortgage statement.</li>
</ol>
<p><em>Standard: ${esc(p.standard)}. ${esc(p.law)}. Information, not legal advice.</em></p>`;
  }
  function lowerRateHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), p = PROGRAMS[t.program], b = budget(caseData);
    return `${header(t, p, name, date)}
<p>I ask that the repayment rate be lowered${p ? `, using ${esc(p.forms.rate)}` : ""}. ${t.withheldMonthly ? `${esc(money(t.withheldMonthly))} a month is being ${t.collection === "withholding" ? "withheld from my benefit" : "asked of me"}.` : ""}</p>
<p>My monthly income is ${esc(money(b.income))} and my necessary expenses are ${esc(money(b.expenses))}${b.left <= 0 ? `, leaving me ${esc(money(-b.left))} short each month` : `, leaving ${esc(money(b.left))}`}. I can pay $[amount] a month.</p>
<p>A list of income and expenses is attached.</p>
<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Phone]</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), p = PROGRAMS[t.program], out = [];
    const push = (id, title, due, rule) => { if (due && due >= today) out.push({ id, type: "filing", kind: "overpayment", title, due, rule, steps: [], servedOn: t.noticeOn, method: "", count: 1, done: false }); };
    if (!p) return out;
    if (!t.appealFiledOn && !t.waiverFiledOn) push("op-stop", "Ask about the overpayment to keep collection from starting", d.stopBy, `${p.law}: ${p.stopDays} days after the notice arrives`);
    if (!t.appealFiledOn) push("op-appeal", `Appeal the overpayment (${p.forms.appeal})`, d.appealBy, `${p.law}; the notice controls`);
    return out;
  }

  return { PROGRAMS, COLLECTION, read, set, addBudget, removeBudget, budget, dates, warnings, appealHtml, waiverOutlineHtml, lowerRateHtml, deadlineEntries, money };
});
