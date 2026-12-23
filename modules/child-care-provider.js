// Child care provider dispute (#1035): daycares and in-home providers sometimes keep deposits, bill for weeks after a
// family has withdrawn, drop a child without the notice the contract promises, or don't give a written report when a
// child is hurt. Keeps the provider (name, license number, licensing agency), the contract (start, weekly rate, notice
// to withdraw, deposit), the withdrawal (notice given on, last day), a disenrollment by the provider, the deposit
// returned, weekly charges W1.. (week of, amount, paid), incidents I1.. (date, what happened, injured, written report
// given), a demand letter date, and documents (exhibits). Flags charges after the notice period, a deposit kept,
// disenrollment with less notice than the contract, an injury without a written report and a demand unanswered.
// Drafts a demand for money back, a records request and a licensing complaint.
//
//   caseData.childCareProvider = { name, license, agency, startOn, rate, noticeDays, deposit, depositBack, withdrewOn,
//     lastDay, droppedOn, droppedNotice, demandOn, charges: [{ id, weekOf, amount, paid }], incidents: [{ id, date,
//     what, injured, report }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.ChildCareProvider) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ChildCareProvider = factory();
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
  const yes = v => v === true || v === "true" || v === "yes";
  const whole = v => { const n = Math.round(Number(String(v == null ? "" : v).replace(/[^\d.]/g, ""))); return Number.isFinite(n) && n >= 0 ? n : 0; };

  const TAG = "child-care";
  const ANSWER_DAYS = 14;
  const DATES = ["startOn", "withdrewOn", "lastDay", "droppedOn", "demandOn"];

  function read(caseData) {
    const t = caseData && caseData.childCareProvider && typeof caseData.childCareProvider === "object" ? caseData.childCareProvider : {};
    return { name: str(t.name), license: str(t.license), agency: str(t.agency), startOn: date(t.startOn), rate: stored(t.rate), noticeDays: whole(t.noticeDays),
      deposit: stored(t.deposit), depositBack: stored(t.depositBack), withdrewOn: date(t.withdrewOn), lastDay: date(t.lastDay), droppedOn: date(t.droppedOn), droppedNotice: whole(t.droppedNotice), demandOn: date(t.demandOn),
      charges: (Array.isArray(t.charges) ? t.charges : []).filter(x => x && x.id).map(x => ({ id: str(x.id), weekOf: date(x.weekOf), amount: stored(x.amount), paid: x.paid === true })),
      incidents: (Array.isArray(t.incidents) ? t.incidents : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), what: str(x.what), injured: x.injured === true, report: x.report === true })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.childCareProvider = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["name", "license", "agency", ...DATES]) if (k in f) t[k] = str(f[k]);
    for (const k of ["rate", "deposit", "depositBack"]) if (k in f) t[k] = dollars(f[k]);
    for (const k of ["noticeDays", "droppedNotice"]) if (k in f) t[k] = whole(f[k]);
    return { record: save(caseData, t) };
  }
  function addCharge(caseData, f = {}) {
    if (!ISO.test(str(f.weekOf))) return { error: "weekOf should be YYYY-MM-DD (the first day of the week billed)." };
    if (!dollars(f.amount)) return { error: "Enter the amount billed." };
    const t = read(caseData), x = { id: nextId(t.charges, "W"), weekOf: str(f.weekOf), amount: dollars(f.amount), paid: yes(f.paid) };
    t.charges.push(x); save(caseData, t); return { item: x };
  }
  function addIncident(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    if (!str(f.what)) return { error: "Say what happened." };
    const t = read(caseData), x = { id: nextId(t.incidents, "I"), date: str(f.date), what: str(f.what), injured: yes(f.injured), report: yes(f.report) };
    t.incidents.push(x); save(caseData, t); return { item: x };
  }
  function updateItem(caseData, id, f = {}) {
    const t = read(caseData), x = t.charges.find(y => y.id === id) || t.incidents.find(y => y.id === id);
    if (!x) return { error: `No charge or incident ${id}.` };
    for (const k of ["paid", "injured", "report"]) if (k in f && k in x) x[k] = yes(f[k]);
    if ("amount" in f && "amount" in x) x.amount = dollars(f.amount);
    if ("what" in f && "what" in x) x.what = str(f.what);
    save(caseData, t); return { item: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.charges.length + t.incidents.length;
    t.charges = t.charges.filter(y => y.id !== id); t.incidents = t.incidents.filter(y => y.id !== id);
    if (t.charges.length + t.incidents.length === n) return { error: `No charge or incident ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const noticeEnds = t.withdrewOn && t.noticeDays ? addDays(t.withdrewOn, t.noticeDays) : "";
    const end = [noticeEnds, t.droppedOn].filter(Boolean).sort()[0] || "";
    const after = end ? t.charges.filter(x => x.weekOf >= end) : [];
    const kept = (t.lastDay || t.droppedOn) && t.deposit > t.depositBack ? t.deposit - t.depositBack : 0;
    const answerBy = t.demandOn ? addDays(t.demandOn, ANSWER_DAYS) : "";
    return { noticeEnds, after: after.map(x => x.id), overcharge: after.reduce((s, x) => s + (x.paid ? x.amount : 0), 0), billedAfter: after.reduce((s, x) => s + x.amount, 0),
      kept, shortNotice: !!t.droppedOn && !!t.noticeDays && t.droppedNotice < t.noticeDays, noReport: t.incidents.filter(x => x.injured && !x.report).map(x => x.id),
      answerBy, answerLate: !!answerBy && today > answerBy };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.name || !t.noticeDays) out.push("Enter the provider, the weekly rate, the deposit and how many days' notice the contract requires to withdraw.");
    if (!t.license && t.name) out.push("Look up the provider's license on the state child care licensing site and enter the number; the inspection reports there are public.");
    if (A.after.length) out.push(`${A.after.join(", ")}: billed for weeks after ${A.noticeEnds && (!t.droppedOn || A.noticeEnds <= t.droppedOn) ? `your notice period ended (${longDate(A.noticeEnds)})` : `the provider dropped your child (${longDate(t.droppedOn)})`}, ${money(A.billedAfter)}${A.overcharge ? `, ${money(A.overcharge)} of it paid` : ""}.`);
    if (A.kept) out.push(`${money(A.kept)} of the ${money(t.deposit)} deposit not returned. Check what the contract says the deposit covers.`);
    if (A.shortNotice) out.push(`The provider gave ${t.droppedNotice} days' notice before dropping your child; the contract requires ${t.noticeDays}. Ask for the weeks' tuition back or not to be billed.`);
    if (A.noReport.length) out.push(`${A.noReport.join(", ")}: a child was hurt and you got no written report. Licensed providers usually must report injuries to parents (and some to the licensing agency); ask for it in writing.`);
    if (A.answerLate) out.push(`No answer to your demand of ${longDate(t.demandOn)} by ${longDate(A.answerBy)}. Small claims court is an option for the money.`);
    out.push("Licensing rules differ by state; the state child care licensing agency takes complaints.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, child's name]")}`);
  const who = t => `${esc(t.name) || "[provider]"}${t.license ? ` (license ${esc(t.license)})` : ""}`;

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), items = [];
    if (A.kept) items.push(`Deposit not returned: ${money(A.kept)}`);
    if (A.overcharge) items.push(`Tuition paid for weeks after ${A.noticeEnds ? `my notice period ended on ${longDate(A.noticeEnds)}` : "my child was dropped"}: ${money(A.overcharge)}`);
    if (A.shortNotice && t.rate) items.push(`Tuition for the notice the contract required but I didn't get: [weeks] at ${money(t.rate)} a week`);
    const owed = A.kept + A.overcharge;
    return p(longDate(today)) + p(`To: ${who(t)}`) + p("Re: Money owed back to me")
      + (t.withdrewOn ? p(`I gave written notice on ${longDate(t.withdrewOn)}${t.lastDay ? `; my child's last day was ${longDate(t.lastDay)}` : ""}.`) : "")
      + p("Under our contract, you owe me:") + ul(items.length ? items : ["[amount and reason]"])
      + p(`Please pay ${owed ? money(owed) : "[amount]"} within ${ANSWER_DAYS} days and stop billing me for any week after ${A.noticeEnds ? longDate(A.noticeEnds) : "[date]"}. If not, I will file in small claims court.`) + sign(name);
  }
  function recordsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${who(t)}`) + p("Re: Request for my child's records")
      + p("Please send me copies of:") + ul(["Every incident and injury report for my child" + (t.incidents.length ? `, including ${t.incidents.map(x => longDate(x.date)).join(", ")}` : ""), "Attendance and sign-in records", "My billing and payment history", "The signed enrollment contract and policies I agreed to"])
      + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), issues = t.incidents.map(x => `${longDate(x.date)}: ${esc(x.what)}${x.injured ? " (my child was hurt" + (x.report ? ")" : "; no written report was given)") : ""}`);
    if (A.shortNotice) issues.push(`My child was dropped from care on ${longDate(t.droppedOn)} with ${t.droppedNotice} days' notice.`);
    return p(longDate(today)) + p(`To: ${esc(t.agency) || "[state child care licensing agency]"}`) + p(`Re: Complaint about ${who(t)}`)
      + p("What happened:") + ul(issues.length ? issues : ["[what happened]"]) + p("I ask the agency to investigate.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return A.answerBy ? [{ id: "ccp-demand", type: "deadline", kind: "child-care-provider", title: `Child care provider's answer to the demand${t.name ? ` (${t.name})` : ""}`, due: A.answerBy,
      rule: `${ANSWER_DAYS} days given in the demand letter`, steps: ["If no answer, consider small claims court."], servedOn: t.demandOn, method: "", count: 1, done: false }] : [];
  }

  return { TAG, read, set, addCharge, addIncident, updateItem, remove, attachDocs, analysis, warnings, demandHtml, recordsHtml, complaintHtml, deadlineEntries, money };
});
