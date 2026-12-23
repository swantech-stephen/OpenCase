// Hospital financial assistance (#1020): nonprofit hospitals must have a written financial assistance (charity care)
// policy, accept applications for 240 days after the first bill after discharge, wait 120 days after that bill (and give
// 30 days' written notice) before extraordinary collection actions such as credit reporting, lawsuits, selling the debt,
// liens or garnishment, and suspend those actions while an application is pending (26 CFR 1.501(r)-4 to -6). Many states
// add their own rules. Keeps the hospital, its income limits, household size and income, each bill, the application and
// decision, and collection steps taken, with documents (exhibits). Flags likely eligibility, collection too early or while
// an application is pending, the application window and no decision. Drafts the application cover letter, a request to
// pause collection and an appeal.
//
//   caseData.hospitalAid = { hospital, nonprofit, fullPct, discountPct, household, income, firstBillOn, appliedOn,
//     docsRequestedOn, docsSentOn, decision, decidedOn, bills: [{ id, date, account, amount, paid }],
//     collections: [{ id, date, action, by }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.HospitalAid) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HospitalAid = factory();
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
  const pct = v => { const n = Number(str(v).replace(/%/g, "")); return Number.isFinite(n) && n > 0 && n <= 1000 ? Math.round(n) : 0; };

  // Federal poverty guidelines, 48 contiguous states (HHS 2025): base for one person and each added person, in cents.
  const FPL = { year: 2025, base: 1565000, each: 550000 };
  const NONPROFIT = { "": "Not sure", yes: "Nonprofit", no: "For-profit or government" };
  const DECISION = { "": "No decision yet", full: "Approved: full", partial: "Approved: discount", denied: "Denied" };
  const ACTIONS = { collector: "Sent to a collection agency", report: "Reported to credit bureaus", lawsuit: "Sued", sold: "Debt sold", lien: "Lien placed", garnish: "Wages or bank garnished", care: "Care deferred or denied" };
  const ECA = ["report", "lawsuit", "sold", "lien", "garnish", "care"];
  const APPLY_DAYS = 240, ECA_DAYS = 120, NOTICE_DAYS = 30, DECIDE_DAYS = 30, NEAR = 30;
  const TAG = "hospital-aid";
  const DATES = ["firstBillOn", "appliedOn", "docsRequestedOn", "docsSentOn", "decidedOn"];

  function read(caseData) {
    const t = caseData && caseData.hospitalAid && typeof caseData.hospitalAid === "object" ? caseData.hospitalAid : {};
    const list = (v, fn) => (Array.isArray(v) ? v : []).filter(x => x && x.id).map(fn).sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || a.id.localeCompare(b.id, undefined, { numeric: true }));
    return { hospital: str(t.hospital), nonprofit: NONPROFIT[t.nonprofit] ? t.nonprofit : "", fullPct: pct(t.fullPct), discountPct: pct(t.discountPct),
      household: Number.isInteger(t.household) && t.household > 0 ? t.household : 0, income: stored(t.income),
      firstBillOn: date(t.firstBillOn), appliedOn: date(t.appliedOn), docsRequestedOn: date(t.docsRequestedOn), docsSentOn: date(t.docsSentOn),
      decision: DECISION[t.decision] ? t.decision : "", decidedOn: date(t.decidedOn),
      bills: list(t.bills, x => ({ id: str(x.id), date: date(x.date), account: str(x.account), amount: stored(x.amount), paid: stored(x.paid) })),
      collections: list(t.collections, x => ({ id: str(x.id), date: date(x.date), action: ACTIONS[x.action] ? x.action : "collector", by: str(x.by) })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.hospitalAid = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("nonprofit" in f && str(f.nonprofit) && !NONPROFIT[f.nonprofit]) return { error: "nonprofit is yes, no or blank." };
    if ("decision" in f && str(f.decision) && !DECISION[f.decision]) return { error: "decision is full, partial, denied or blank." };
    if ("household" in f && str(f.household) !== "") { const n = Number(f.household); if (!Number.isInteger(n) || n < 1 || n > 20) return { error: "household is the number of people, 1 to 20." }; }
    for (const k of ["fullPct", "discountPct"]) if (k in f && str(f[k]) !== "" && !pct(f[k])) return { error: `${k} is a percent of the poverty guideline, like 200.` };
    for (const k of ["hospital", "nonprofit", "decision", ...DATES]) if (k in f) t[k] = str(f[k]);
    for (const k of ["fullPct", "discountPct"]) if (k in f) t[k] = pct(f[k]);
    if ("household" in f) t.household = str(f.household) === "" ? 0 : Number(f.household);
    if ("income" in f) t.income = dollars(f.income);
    return { record: save(caseData, t) };
  }
  function addBill(caseData, f = {}) {
    if (!str(f.date) || !ISO.test(str(f.date))) return { error: "Enter the bill date as YYYY-MM-DD." };
    if (!dollars(f.amount)) return { error: "Enter the amount billed." };
    const t = read(caseData), x = { id: nextId(t.bills, "B"), date: str(f.date), account: str(f.account), amount: dollars(f.amount), paid: dollars(f.paid) };
    t.bills.push(x); if (!t.firstBillOn || x.date < t.firstBillOn) t.firstBillOn = x.date;
    save(caseData, t); return { item: x };
  }
  function addCollection(caseData, f = {}) {
    if (!str(f.date) || !ISO.test(str(f.date))) return { error: "Enter the date as YYYY-MM-DD." };
    if (str(f.action) && !ACTIONS[f.action]) return { error: `action is one of ${Object.keys(ACTIONS).join(", ")}.` };
    const t = read(caseData), x = { id: nextId(t.collections, "C"), date: str(f.date), action: str(f.action) || "collector", by: str(f.by) };
    t.collections.push(x); save(caseData, t); return { item: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.bills.length + t.collections.length;
    t.bills = t.bills.filter(y => y.id !== id); t.collections = t.collections.filter(y => y.id !== id);
    if (t.bills.length + t.collections.length === n) return { error: `No ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  /** Household income as a percent of the poverty guideline (0 when unknown) */
  function povertyPct(t) {
    if (!t.household || !t.income) return 0;
    return Math.round((t.income / (FPL.base + FPL.each * (t.household - 1))) * 100);
  }
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), level = povertyPct(t), covered = t.nonprofit !== "no";
    const billed = t.bills.reduce((s, x) => s + x.amount, 0), paid = t.bills.reduce((s, x) => s + Math.min(x.paid, x.amount), 0);
    const applyBy = t.firstBillOn ? addDays(t.firstBillOn, APPLY_DAYS) : "", ecaFrom = t.firstBillOn ? addDays(t.firstBillOn, ECA_DAYS) : "";
    const pending = !!t.appliedOn && !t.decision, complete = t.docsSentOn > t.appliedOn ? t.docsSentOn : t.appliedOn;
    const ecas = t.collections.filter(x => ECA.includes(x.action));
    return { level, billed, paid, owed: billed - paid, applyBy, ecaFrom,
      likely: !level ? "" : t.fullPct && level <= t.fullPct ? "full" : t.discountPct && level <= t.discountPct ? "partial" : (t.fullPct || t.discountPct) ? "over" : "",
      tooEarly: covered && ecaFrom ? ecas.filter(x => x.date < ecaFrom).map(x => x.id) : [],
      whilePending: covered && t.appliedOn ? ecas.filter(x => x.date >= t.appliedOn && (pending || (t.decidedOn && x.date < t.decidedOn))).map(x => x.id) : [],
      near: !t.appliedOn && !!applyBy && today <= applyBy && today >= addDays(applyBy, -NEAR), missed: !t.appliedOn && !!applyBy && today > applyBy,
      complete, decideBy: t.appliedOn ? addDays(complete, DECIDE_DAYS) : "", noDecision: pending && today > addDays(complete, DECIDE_DAYS),
      docsOwed: !!t.docsRequestedOn && (!t.docsSentOn || t.docsSentOn < t.docsRequestedOn) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.hospital) out.push("Enter the hospital, then ask it for its financial assistance policy and application. Nonprofit hospitals must post them and give them free on request.");
    if (t.nonprofit === "") out.push("Check whether the hospital is a nonprofit. Most are; the federal charity care rules apply to nonprofit hospitals, and many states have rules for all hospitals.");
    if (!t.household || !t.income) out.push("Enter your household size and yearly income to see where you are against the poverty guideline.");
    if (A.likely === "full") out.push(`Your income is about ${A.level}% of the ${FPL.year} poverty guideline, within the policy's free-care limit. Apply even if the bill is old or with a collector.`);
    else if (A.likely === "partial") out.push(`Your income is about ${A.level}% of the ${FPL.year} poverty guideline, within the policy's discount limit. Apply.`);
    else if (A.level && !A.likely) out.push(`Your income is about ${A.level}% of the ${FPL.year} poverty guideline. Enter the policy's income limits to compare; many policies cover up to 200% to 400%.`);
    if (A.near) out.push(`The application window typically closes ${longDate(A.applyBy)}, 240 days after the first bill. Apply now, even with documents to follow.`);
    if (A.missed) out.push(`It's past 240 days from the first bill (${longDate(A.applyBy)}). Apply anyway; many hospitals still consider late applications.`);
    if (A.docsOwed) out.push("The hospital asked for more documents. Send them and keep proof; an incomplete application can be closed.");
    if (A.tooEarly.length) out.push(`${A.tooEarly.join(", ")}: collection steps before ${longDate(A.ecaFrom)}, 120 days after the first bill. Nonprofit hospitals generally can't take those steps that early; ask the hospital to reverse them.`);
    if (A.whilePending.length) out.push(`${A.whilePending.join(", ")}: collection steps while your application was pending. Ask the hospital to stop and reverse them until it decides.`);
    if (A.noDecision) out.push(`No decision ${DECIDE_DAYS} days after your application was complete (${longDate(A.complete)}). Ask in writing for a decision and that collection stays paused.`);
    if (t.decision === "denied" || t.decision === "partial") out.push("Ask for the reason in writing and appeal if your income, household or expenses were counted wrong. Ask for a refund of anything paid above the amount you owe after the discount.");
    out.push("Also ask for an itemized bill and check it for errors and duplicate charges.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email, date of birth or patient account]")}`);
  const head = (t, today, re) => p(longDate(today)) + p(`To: ${esc(t.hospital) || "[hospital]"}, financial assistance office`) + p(`Re: ${re}`);
  const billList = t => ul(t.bills.length ? t.bills.map(x => `${longDate(x.date)}${x.account ? `, account ${esc(x.account)}` : ""}: ${money(x.amount)}${x.paid ? ` (paid ${money(x.paid)})` : ""}`) : ["[bills]"]);
  function applicationHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "Application for financial assistance") + p("Enclosed is my application for financial assistance for these bills:") + billList(t)
      + p(`My household has ${t.household || "[number]"} people and a yearly income of ${t.income ? money(t.income) : "[income]"}. Proof of income is enclosed.`)
      + p("While this application is pending, please hold the account and do not report it, sell it, sue or send it to collections. Please tell me in writing if you need anything else, and send your decision in writing.") + sign(name);
  }
  function pauseHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), steps = t.collections.filter(x => A.tooEarly.includes(x.id) || A.whilePending.includes(x.id));
    return head(t, today, "Request to pause and reverse collection") + p(`${t.appliedOn ? `I applied for financial assistance on ${longDate(t.appliedOn)}.` : "I am applying for financial assistance."} Please stop collection on these bills while my application is considered:`) + billList(t)
      + (steps.length ? p("These steps were taken too early or while my application was pending; please reverse them, including any credit reporting:") + ul(steps.map(x => `${longDate(x.date)}: ${esc(ACTIONS[x.action])}${x.by ? ` by ${esc(x.by)}` : ""}`)) : "")
      + p("Please confirm in writing.") + sign(name);
  }
  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return head(t, today, "Appeal of financial assistance decision") + p(`I appeal the decision${t.decidedOn ? ` dated ${longDate(t.decidedOn)}` : ""} (${esc(DECISION[t.decision] || "decision")}).`)
      + p(`My household has ${t.household || "[number]"} people with yearly income of ${t.income ? money(t.income) : "[income]"}${A.level ? `, about ${A.level}% of the federal poverty guideline` : ""}${t.fullPct ? `; your policy gives free care up to ${t.fullPct}%` : ""}${t.discountPct ? ` and a discount up to ${t.discountPct}%` : ""}.`)
      + p("Please reconsider, tell me the reason for the decision and the information you used, and refund any amount I paid above what I owe after assistance.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.applyBy && !t.appliedOn) out.push({ id: "hfa-apply", type: "deadline", kind: "hospital-aid", title: `Apply for financial assistance at ${t.hospital || "the hospital"}`, due: A.applyBy, rule: "240 days after the first bill (26 CFR 1.501(r)-6)", steps: ["Send the application with proof of income; ask the hospital to hold the account."], servedOn: t.firstBillOn, method: "", count: 1, done: false });
    if (A.ecaFrom && !t.appliedOn) out.push({ id: "hfa-collection", type: "deadline", kind: "hospital-aid", title: "Earliest date for credit reporting or a lawsuit on the hospital bill", due: A.ecaFrom, rule: "120 days after the first bill, with 30 days' notice", steps: ["Apply before this date if you can."], servedOn: t.firstBillOn, method: "", count: 1, done: false });
    if (t.appliedOn && !t.decision) out.push({ id: "hfa-decision", type: "deadline", kind: "hospital-aid", title: "Hospital financial assistance decision expected", due: A.decideBy, rule: `${DECIDE_DAYS} days after a complete application`, steps: ["Ask for the decision in writing."], servedOn: t.appliedOn, method: "", count: 1, done: false });
    return out;
  }

  return { FPL, NONPROFIT, DECISION, ACTIONS, TAG, NOTICE_DAYS, read, set, addBill, addCollection, remove, attachDocs, povertyPct, analysis, warnings, applicationHtml, pauseHtml, appealHtml, deadlineEntries, money };
});
