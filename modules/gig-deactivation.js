// Gig or app worker deactivated (#980): rideshare, delivery and freelance platforms can deactivate an account with
// little explanation and hold earnings. Most have an in-app appeal; a background check reason brings the right to see
// and dispute the report; privacy laws in some states give a right to the data behind the decision; the terms often
// require arbitration; and some cities protect app drivers from unfair deactivation. Keeps the account, the stated
// reason, the worker's counter-evidence E1.., held earnings, the appeal and data request, documents (exhibits), and
// drafts an appeal, a data request and a demand for held earnings.
//
//   caseData.gigDeactivation = { platform, work, accountId, startedOn, deactivatedOn, reasonKind, reason, rating,
//     jobs, held, weekly, appealDays, appealSentOn, answerOn, answer, dataAskedOn, dataGotOn, arbitration,
//     evidence: [{ id: E1, on, what }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.GigDeactivation) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GigDeactivation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const WORK = { rideshare: "Rideshare driving", delivery: "Delivery", freelance: "Freelance or task marketplace", other: "Other" };
  const REASONS = { rating: "Low rating", complaint: "Customer complaint", background: "Background or driving record check", fraud: "Suspected fraud or policy violation", documents: "Expired or rejected documents", unknown: "No reason given", other: "Other" };
  const ARB = { yes: "Yes", no: "No", unsure: "Not sure" };
  const DATA_DAYS = 45;
  const DEFAULT_APPEAL_DAYS = 30;
  const DATES = ["startedOn", "deactivatedOn", "appealSentOn", "answerOn", "dataAskedOn", "dataGotOn"];
  const TEXT = ["platform", "accountId", "reason", "rating", "answer"];
  const MONEY = ["held", "weekly"];
  const TAG = "gig-deactivation";

  function read(caseData) {
    const t = caseData && caseData.gigDeactivation && typeof caseData.gigDeactivation === "object" ? caseData.gigDeactivation : {};
    const out = { work: WORK[t.work] ? t.work : "rideshare", reasonKind: REASONS[t.reasonKind] ? t.reasonKind : "unknown", arbitration: ARB[t.arbitration] ? t.arbitration : "unsure",
      jobs: Number.isInteger(t.jobs) && t.jobs >= 0 ? t.jobs : 0, appealDays: Number.isInteger(t.appealDays) && t.appealDays > 0 ? t.appealDays : DEFAULT_APPEAL_DAYS,
      evidence: (Array.isArray(t.evidence) ? t.evidence : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), what: str(x.what) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.gigDeactivation = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["work", WORK], ["reasonKind", REASONS], ["arbitration", ARB]]) if (k in f && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    for (const k of ["jobs", "appealDays"]) if (k in f) { const n = Number(f[k]); if (k === "jobs" && str(f[k]) === "") { t.jobs = 0; continue; } if (!Number.isInteger(n) || n < (k === "jobs" ? 0 : 1) || n > 1e6) return { error: `${k} is a whole number.` }; t[k] = n; }
    for (const k of [...TEXT, ...DATES, "work", "reasonKind", "arbitration"]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addEvidence(caseData, f = {}) {
    if (!str(f.what)) return { error: "Describe the evidence." };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: `E${t.evidence.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, on: date(f.on), what: str(f.what) };
    t.evidence.push(x); save(caseData, t); return { item: x };
  }
  function removeEvidence(caseData, id) { const t = read(caseData), n = t.evidence.length; t.evidence = t.evidence.filter(x => x.id !== id); if (n === t.evidence.length) return { error: `No evidence ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const weeksOut = t.deactivatedOn && today > t.deactivatedOn ? Math.floor(daysBetween(t.deactivatedOn, today) / 7) : 0;
    return { appealBy: t.deactivatedOn && !t.appealSentOn ? addDays(t.deactivatedOn, t.appealDays) : "", dataDue: t.dataAskedOn && !t.dataGotOn ? addDays(t.dataAskedOn, DATA_DAYS) : "",
      weeksOut, lost: weeksOut * t.weekly };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.appealSentOn) out.push(`Use the platform's appeal or review process first${A.appealBy ? `; check its terms for the deadline (estimated ${A.appealBy})` : ""}. Stay factual and attach proof.`);
    if (A.appealBy && today > A.appealBy) out.push(`The estimated appeal date (${A.appealBy}) has passed; appeal anyway and ask in writing whether a late appeal is accepted.`);
    if (t.reasonKind === "background") out.push("If a background or driving record check was the reason, you have the right to a copy of the report and to dispute errors with the screening company; see Background check report.");
    if (t.reasonKind === "unknown" || t.reasonKind === "fraud") out.push("Ask in writing for the specific reason and the information it was based on. Some states' privacy laws give a right to the personal data a company holds, often answered within 45 days.");
    if (t.reasonKind === "rating" && !t.rating) out.push("Write down your rating, acceptance rate and number of jobs; screenshots of your stats help.");
    if (t.held) out.push(`Earnings of ${money(t.held)} are being held. Ask in writing when they'll be paid; money already earned is usually owed even after deactivation.`);
    if (t.arbitration !== "no") out.push("Check the terms for an arbitration clause. Many require arbitration instead of court, and some let you opt out only within a short time after signing up; see Arbitration.");
    out.push("Some cities and states protect app-based drivers from unfair deactivation (for example Seattle and New York City). Check your local labor standards office.");
    if (t.work !== "freelance") out.push("If the platform controls how you work, you may be an employee under some laws, which can change what you're owed; see Misclassification.");
    if (A.dataDue && today > A.dataDue) out.push(`No data by ${A.dataDue}: ask again and mention the privacy law you relied on.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (t, name) => p(`${esc(name) || "[your name]"}<br>Account: ${esc(t.accountId) || "[account email or ID]"}<br>[phone, email]`);
  const head = (t, today, re) => p(longDate(today)) + p(`To: ${esc(t.platform) || "[platform]"} ${re}`) + p(`Re: Account ${esc(t.accountId) || "[ID]"}, deactivated ${t.deactivatedOn ? longDate(t.deactivatedOn) : "[date]"}`);
  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "driver/worker support, deactivation appeals")
      + p(`I ask you to review and reverse the deactivation of my account. ${t.startedOn ? `I have worked on your platform since ${longDate(t.startedOn)}` : "I have worked on your platform"}${t.jobs ? `, completing ${t.jobs.toLocaleString("en-US")} jobs` : ""}${t.rating ? ` with a rating of ${esc(t.rating)}` : ""}.`)
      + p(`The reason given was: ${t.reason ? `“${esc(t.reason)}”` : esc(REASONS[t.reasonKind].toLowerCase())}.${t.reasonKind === "unknown" ? " Please tell me the specific reason and what it was based on." : ""}`)
      + (t.evidence.length ? p("The facts:") + `<ol>${t.evidence.map(x => `<li>${x.on ? `${longDate(x.on)}: ` : ""}${esc(x.what)}</li>`).join("")}</ol>` : "")
      + p("Please reactivate my account, or explain in writing why not and how I can respond.") + sign(t, name);
  }
  function dataHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "privacy team")
      + p("Under the privacy laws that apply to me, please send me a copy of the personal information you hold about me, including:")
      + `<ol><li>Any ratings, complaints, reports or flags tied to my account, with dates.</li><li>Any background or driving record report and the company that prepared it.</li><li>The information and any automated system used to decide to deactivate my account.</li><li>My earnings, tips and payout history, including amounts held.</li></ol>`
      + p("Please respond within the time the law requires (often 45 days).") + sign(t, name);
  }
  function paymentHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "payments support")
      + p(`My account was deactivated, and ${t.held ? money(t.held) : "[amount]"} in earnings for work I already completed has not been paid. Please pay it by ${longDate(addDays(today, 14))} and send an itemized statement of my final earnings.`)
      + p("If it isn't paid, I plan to file a wage claim or other claim.") + sign(t, name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.appealBy) out.push({ id: "gig-appeal", type: "deadline", kind: "gig-deactivation", title: `Appeal the deactivation (estimate; check ${t.platform || "the platform"}'s terms)`, due: A.appealBy, rule: `${t.appealDays} days after deactivation`, steps: ["Appeal in the app or by email with your proof."], servedOn: t.deactivatedOn, method: "", count: 1, done: false });
    if (A.dataDue) out.push({ id: "gig-data", type: "deadline", kind: "gig-deactivation", title: "Data request answer due", due: A.dataDue, rule: `${DATA_DAYS} days after asking (varies by law)`, steps: ["Ask again if nothing arrives."], servedOn: t.dataAskedOn, method: "", count: 1, done: false });
    return out;
  }

  return { WORK, REASONS, ARB, TAG, read, set, addEvidence, removeEvidence, attachDocs, analysis, warnings, appealHtml, dataHtml, paymentHtml, deadlineEntries, money };
});
