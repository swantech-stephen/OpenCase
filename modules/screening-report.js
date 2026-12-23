// Tenant screening or background check report is wrong (#915). A landlord or employer turned someone down because of a
// screening report with mistakes: someone else's record, a dismissed or sealed case shown as open, an old item, or an
// eviction that ended in the tenant's favor. The Fair Credit Reporting Act covers these reports: the adverse action notice
// names the company (15 U.S.C. § 1681m(a)); a free copy may be asked for within 60 days of it (§ 1681j(b)); the company
// must reinvestigate a dispute within 30 days, 45 if the person sends more information during that time (§ 1681i(a)(1)),
// and send the results within 5 business days after (§ 1681i(a)(6)); arrests without a conviction and civil judgments
// generally drop off after 7 years (§ 1681c(a)); and suits are due 2 years from discovery, 5 at most (§ 1681p).
// For a job, the employer must give a copy of the report before acting on it (§ 1681b(b)(3)). Kept as:
//
//   caseData.screeningReport = { purpose: rental|job|other|"", company, companyAddress, user, deniedOn, noticeOn, preAdverseOn, reportRequestedOn,
//     reportReceivedOn, disputeSentOn, disputeReceivedOn, moreInfoOn, resultsOn, notes,
//     items: [{ id, what, problem: notme|dismissed|old|outcome|duplicate|other, fix }],
//     events: [{ id, date, kind: call|letter|email|online|other, who, said }] }
//
// Pure logic with no DOM code, shared by the browser (window.ScreeningReport) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ScreeningReport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y + n, m - 1, dd)); if (x.getUTCMonth() !== m - 1) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const addBusinessDays = (d, n) => { let x = d, left = n; while (left > 0) { x = addDays(x, 1); const w = new Date(ms(x)).getUTCDay(); if (w !== 0 && w !== 6) left--; } return x; };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);

  const PURPOSE = { rental: "A rental application", job: "A job", other: "Something else (insurance, a loan, a license)" };
  const PROBLEM = {
    notme: "Not me: someone else's record (same or similar name)",
    dismissed: "Dismissed, sealed or expunged, but shown as open or against me",
    old: "Too old to report (an arrest without conviction or a judgment over 7 years old)",
    outcome: "Wrong outcome or amount (an eviction I won, a debt I paid)",
    duplicate: "The same item listed more than once",
    other: "Other mistake"
  };
  const EVENT = { call: "Call", letter: "Letter", email: "Email", online: "Online dispute", other: "Other" };
  const FREE_REPORT_DAYS = 60, REINVESTIGATE_DAYS = 30, EXTENDED_DAYS = 45, RESULTS_BUSINESS_DAYS = 5;
  const DATES = ["deniedOn", "noticeOn", "preAdverseOn", "reportRequestedOn", "reportReceivedOn", "disputeSentOn", "disputeReceivedOn", "moreInfoOn", "resultsOn"];
  const TEXT = ["company", "companyAddress", "user", "notes"];

  function read(caseData) {
    const t = caseData && caseData.screeningReport && typeof caseData.screeningReport === "object" ? caseData.screeningReport : {};
    const out = { purpose: PURPOSE[t.purpose] ? t.purpose : "",
      items: (Array.isArray(t.items) ? t.items : []).filter(x => x && typeof x === "object" && str(x.what)).map(x => ({ id: str(x.id), what: str(x.what), problem: PROBLEM[x.problem] ? x.problem : "other", fix: str(x.fix) })),
      events: (Array.isArray(t.events) ? t.events : []).filter(x => x && typeof x === "object" && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), kind: EVENT[x.kind] ? x.kind : "other", who: str(x.who), said: str(x.said) }))
        .sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.screeningReport = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("purpose" in f && str(f.purpose) && !PURPOSE[f.purpose]) return { error: `purpose is one of: ${Object.keys(PURPOSE).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("purpose" in f) t.purpose = str(f.purpose);
    return { record: save(caseData, t) };
  }
  /** A wrong item on the report: { what, problem, fix } */
  function addItem(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say which item on the report is wrong." };
    if (str(f.problem) && !PROBLEM[f.problem]) return { error: `problem is one of: ${Object.keys(PROBLEM).join(", ")}.` };
    const t = read(caseData), x = { id: id(), what: str(f.what), problem: str(f.problem) || "other", fix: str(f.fix) };
    t.items.push(x); save(caseData, t);
    return { item: x };
  }
  function addEvent(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (str(f.kind) && !EVENT[f.kind]) return { error: `kind is one of: ${Object.keys(EVENT).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), kind: str(f.kind) || "call", who: str(f.who), said: str(f.said) };
    t.events.push(x); save(caseData, t);
    return { event: x };
  }
  function remove(caseData, rid) {
    const t = read(caseData), n = t.items.length + t.events.length;
    t.items = t.items.filter(x => x.id !== rid); t.events = t.events.filter(x => x.id !== rid);
    if (t.items.length + t.events.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  function dates(caseData) {
    const t = read(caseData), start = t.disputeReceivedOn || t.disputeSentOn;
    const extended = !!(start && t.moreInfoOn && t.moreInfoOn >= start && t.moreInfoOn <= addDays(start, REINVESTIGATE_DAYS));
    const investigateBy = start ? addDays(start, extended ? EXTENDED_DAYS : REINVESTIGATE_DAYS) : "";
    const discovered = t.noticeOn || t.deniedOn || t.reportReceivedOn;
    return {
      freeReportBy: t.noticeOn && !t.reportRequestedOn ? addDays(t.noticeOn, FREE_REPORT_DAYS) : "",
      investigateBy, extended, countedFromSent: !!(start && !t.disputeReceivedOn),
      resultsBy: investigateBy && !t.resultsOn ? addBusinessDays(investigateBy, RESULTS_BUSINESS_DAYS) : "",
      limitBy: discovered ? addYears(discovered, 2) : ""
    };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), has = k => t.items.some(x => x.problem === k), out = [];
    if (!t.company) out.push("Add the screening company's name: it must be on the denial notice (the adverse action notice).");
    if (d.freeReportBy) out.push(`Ask for your free copy of the report by ${d.freeReportBy} (60 days after the notice).`);
    if (!t.items.length) out.push("List each wrong item on the report and what it should say.");
    if (has("notme")) out.push("For someone else's record: compare the full name, date of birth and the last digits of the Social Security number on the report with yours, and say which don't match.");
    if (has("dismissed")) out.push("For a dismissed, sealed or expunged case: attach the court's order or the docket showing the result.");
    if (has("old")) out.push("Arrests that didn't lead to a conviction and civil judgments generally can't be reported after 7 years (15 U.S.C. § 1681c(a)). Convictions can be reported longer under federal law, but some states limit them.");
    if (t.purpose === "job" && t.preAdverseOn && !t.disputeSentOn) out.push("For a job, the employer must give you the report before deciding. Tell the employer now, in writing, that you're disputing it, and send the dispute to the company the same day.");
    if (t.purpose === "rental") out.push("Ask the landlord to hold the unit or reconsider while the dispute is open, and send the corrected report when it comes.");
    if (d.investigateBy) out.push(`The company must finish its reinvestigation by ${d.investigateBy}${d.extended ? " (45 days, because you sent more information)" : ""}${d.countedFromSent ? "; counted from the day you sent it, so add the mailing days" : ""}, and send the results within 5 business days.`);
    if (d.investigateBy && d.investigateBy < today && !t.resultsOn) out.push(`No results yet and the ${d.extended ? 45 : 30} days have passed. Write to the company, and consider a complaint to the Consumer Financial Protection Bureau.`);
    if (d.limitBy) out.push(`A lawsuit under the FCRA is generally due 2 years from when you found out (about ${d.limitBy}), and no later than 5 years from the violation.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}<br>[Address]<br>[Date of birth and last 4 digits of SSN, if the company asks, to find the file]`);
  const header = t => `${p(longDate(todayIso()))}${p(`${esc(t.company) || "[Screening company]"}<br>${esc(t.companyAddress) || "[Address]"}`)}`;
  const itemList = t => `<ol>${t.items.map(x => `<li>${esc(x.what)}: ${esc(PROBLEM[x.problem])}${x.fix ? `. It should say: ${esc(x.fix)}` : ""}</li>`).join("") || "<li>[Each wrong item and what it should say]</li>"}</ol>`;
  const purposeLine = t => (t.user ? ` prepared for ${esc(t.user)}${t.purpose ? ` (${esc(PURPOSE[t.purpose]).toLowerCase()})` : ""}` : "");

  function requestHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return header(t) + p("Re: Request for a free copy of my file")
      + p(`${t.noticeOn ? `On ${longDate(t.noticeOn)} I received an adverse action notice` : "I received an adverse action notice"}${t.user ? ` from ${esc(t.user)}` : ""} naming your company. Under 15 U.S.C. § 1681j(b) and § 1681g, please send me a free copy of everything in my file, including the report${purposeLine(t)} and the sources of the information.`)
      + sign(name);
  }
  function disputeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return header(t) + p(`Re: Dispute of the report${purposeLine(t)}`)
      + p("To the screening company:")
      + p("The following items on my report are inaccurate or incomplete:") + itemList(t)
      + p("Under 15 U.S.C. § 1681i, please reinvestigate, delete or correct these items, and send me the results and a corrected copy. Please also send the corrected report to everyone who received the report in the last 2 years for employment, or 6 months otherwise (§ 1681i(d)).")
      + p("Enclosed: a copy of the report with the items marked, and my supporting documents.")
      + sign(name);
  }
  function userHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return `${p(longDate(todayIso()))}${p(`${esc(t.user) || "[Landlord or employer]"}`)}`
      + p(`Re: ${t.purpose === "job" ? "My application" : "My rental application"}${t.deniedOn ? `, decision of ${longDate(t.deniedOn)}` : ""}`)
      + p(`The report from ${esc(t.company) || "[screening company]"} that you relied on is wrong. I have disputed it with the company${t.disputeSentOn ? ` on ${longDate(t.disputeSentOn)}` : ""}. The errors:`) + itemList(t)
      + p(`I ask you to reconsider${t.purpose === "rental" ? " and hold the unit" : ""} while the dispute is decided. I will send you the corrected report as soon as I get it.`)
      + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.screeningReport) return [];
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "screening-report", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    push("srp-report", `Ask for the free copy of the screening report${t.company ? `: ${t.company}` : ""}`, d.freeReportBy, "60 days after the adverse action notice (15 U.S.C. § 1681j(b))", ["Send the request in writing or online."]);
    push("srp-results", `Results of the screening report dispute are due${t.company ? `: ${t.company}` : ""}`, d.resultsBy, `${d.extended ? EXTENDED_DAYS : REINVESTIGATE_DAYS} days to reinvestigate, then 5 business days to send the results (15 U.S.C. § 1681i)`, ["If nothing arrives, write to the company and consider a CFPB complaint."]);
    push("srp-limit", "FCRA lawsuit time limit", d.limitBy, "2 years from discovering the violation, 5 at most (15 U.S.C. § 1681p)", ["File before this date."]);
    return out;
  }

  return { PURPOSE, PROBLEM, EVENT, read, set, addItem, addEvent, remove, dates, warnings, requestHtml, disputeHtml, userHtml, deadlineEntries };
});
