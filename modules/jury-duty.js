// Jury duty (#969). A summons sets a report date and a date to reply by; courts usually allow a postponement and
// excuse people for hardship, caregiving, a medical reason, a recent service or an age limit, each with proof.
// Missing it can bring a notice to appear or an order to show cause. Keeps the summons, the request and its proof
// (exhibits), the court's answer, and drafts a postponement or excuse request, a letter to an employer, and a
// response to a failure-to-appear notice.
//
//   caseData.juryDuty = { court, jurorNo, reportOn, replyBy, state, request: none|postpone|excuse, reason,
//     preferFrom, preferTo, sentOn, answer: pending|granted|denied, answeredOn, newReportOn, missed, missedNoticeOn,
//     hearingOn, employer, proof: [uid], notes }
//
// Pure logic with no DOM code, shared by the browser (window.JuryDuty) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JuryDuty = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const REQUESTS = { none: "Serving as summoned", postpone: "Postpone to a later date", excuse: "Ask to be excused" };
  const ANSWERS = { pending: "Waiting on the court", granted: "Granted", denied: "Denied" };
  const REASONS = {
    medical: { label: "Medical condition", proof: "a doctor's note saying you can't serve (it doesn't need your diagnosis)" },
    caregiver: { label: "Caring for a child or someone who can't be left", proof: "who you care for and why no one else can" },
    hardship: { label: "Financial hardship", proof: "your employer doesn't pay for jury service, or you're self-employed, and what you'd lose" },
    travel: { label: "Planned travel or school", proof: "the tickets or school schedule" },
    served: { label: "Served recently", proof: "the date and court of your last service" },
    age: { label: "Age limit", proof: "your date of birth (many states let people over an age, often 70 or 75, opt out)" },
    other: { label: "Other", proof: "" }
  };
  const DATES = ["reportOn", "replyBy", "preferFrom", "preferTo", "sentOn", "answeredOn", "newReportOn", "missedNoticeOn", "hearingOn"];
  const TAG = "jury-duty";

  function read(caseData) {
    const t = caseData && caseData.juryDuty && typeof caseData.juryDuty === "object" ? caseData.juryDuty : {};
    const out = { court: str(t.court), jurorNo: str(t.jurorNo), state: str(t.state).toUpperCase().slice(0, 2), request: REQUESTS[t.request] ? t.request : "none",
      reason: REASONS[t.reason] ? t.reason : "", answer: ANSWERS[t.answer] ? t.answer : "pending", missed: !!t.missed, employer: str(t.employer), proof: uids(t.proof), notes: str(t.notes) };
    DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.juryDuty = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("request" in f && !REQUESTS[f.request]) return { error: `request is one of ${Object.keys(REQUESTS).join(", ")}.` };
    if ("answer" in f && !ANSWERS[f.answer]) return { error: `answer is one of ${Object.keys(ANSWERS).join(", ")}.` };
    if ("reason" in f && str(f.reason) && !REASONS[f.reason]) return { error: `reason is one of ${Object.keys(REASONS).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const k of ["court", "jurorNo", "employer", "notes", "request", "answer", "reason", ...DATES]) if (k in f) t[k] = str(f[k]);
    if ("missed" in f) t.missed = f.missed === true || f.missed === "true";
    if (t.preferFrom && t.preferTo && t.preferTo < t.preferFrom) return { error: "preferTo is before preferFrom." };
    return { record: save(caseData, t) };
  }
  function attachProof(caseData, list = []) { const t = read(caseData); t.proof = uids([...t.proof, ...list]); save(caseData, t); return { proof: t.proof }; }

  /** The date that matters now: the new report date if postponed, else the report date */
  function serveOn(t) { return t.request === "postpone" && t.answer === "granted" && t.newReportOn ? t.newReportOn : t.reportOn; }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [], on = serveOn(t);
    if (!t.reportOn) out.push("Add the report date and the date to reply by from the summons.");
    if (t.replyBy && !t.sentOn && t.request !== "none" && t.answer === "pending") out.push(today > t.replyBy ? `The reply date ${t.replyBy} has passed: contact the jury office today.` : `Send the request by ${t.replyBy}: ${daysBetween(today, t.replyBy)} days left.`);
    if (t.request !== "none" && t.sentOn && t.answer === "pending" && on && daysBetween(today, on) <= 7 && today <= on) out.push(`No answer yet and the report date is ${on}: call the jury office. Unless excused, plan to report.`);
    if (t.request === "excuse" && t.answer === "denied") out.push("Excuse denied: many courts will still grant a postponement if you ask.");
    if (t.reason && REASONS[t.reason].proof && !t.proof.length && t.request !== "none") out.push(`Proof that usually helps: ${REASONS[t.reason].proof}.`);
    if (t.missed) out.push(t.hearingOn ? `There's a hearing on ${t.hearingOn}. Go, bring the summons and any proof of why you missed it; courts often just reschedule service.` : "Missed jury duty: answer any notice right away and ask to reschedule; courts usually prefer service to penalties.");
    if (t.employer) out.push("Many states bar employers from firing or punishing someone for jury service; give your employer a copy of the summons.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const re = t => `Juror ${esc(t.jurorNo) || "[juror number]"}${t.reportOn ? `, summoned for ${longDate(t.reportOn)}` : ""}`;
  function requestHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), R = REASONS[t.reason];
    const ask = t.request === "excuse" ? `I respectfully ask to be excused from jury service${R ? ` because of: ${esc(R.label.toLowerCase())}` : ""}.`
      : `I respectfully ask to postpone my jury service${t.preferFrom ? ` to a date between ${longDate(t.preferFrom)} and ${longDate(t.preferTo || t.preferFrom)}` : " to a later date"}${R ? `, because of: ${esc(R.label.toLowerCase())}` : ""}.`;
    return p(longDate(today)) + p(`To: ${esc(t.court) || "[court]"}, Jury Office`) + p(`Re: ${re(t)}`) + p(ask) + p("[Explain briefly.]")
      + (t.proof.length ? p("Enclosed:") + `<ul>${t.proof.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "")
      + p(t.request === "excuse" ? "If the court can't excuse me, I ask instead to postpone my service." : "I am willing to serve and will report on the new date.") + sign(name);
  }
  function employerHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), on = serveOn(t);
    return p(longDate(today)) + p(`To: ${esc(t.employer) || "[employer]"}`) + p("Re: Jury service")
      + p(`I've been summoned for jury service${t.court ? ` at ${esc(t.court)}` : ""}${on ? ` starting ${longDate(on)}` : ""}. A copy of the summons is attached. I'll let you know as soon as I learn how long I'm needed.`) + sign(name);
  }
  function missedHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.court) || "[court]"}${t.hearingOn ? "" : ", Jury Office"}`) + p(`Re: ${re(t)}${t.missedNoticeOn ? `; notice dated ${longDate(t.missedNoticeOn)}` : ""}`)
      + p("I did not appear on my report date because [explain: the summons didn't reach me, a medical issue, an emergency]. I did not mean to ignore the court's summons.")
      + p("I ask the court to reschedule my jury service, and I will report on the new date.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), out = [], on = serveOn(t);
    if (t.replyBy && !t.sentOn && t.request !== "none" && t.answer === "pending") out.push({ id: "jdy-reply", type: "deadline", kind: "jury-duty", title: "Reply to the jury summons", due: t.replyBy, rule: "Date on the summons", steps: ["Send the postponement or excuse request from Jury duty."], servedOn: "", method: "", count: 1, done: false });
    if (on && !(t.request === "excuse" && t.answer === "granted")) out.push({ id: "jdy-report", type: "deadline", kind: "jury-duty", title: "Report for jury duty", due: on, rule: "Report date", steps: ["Call the night before or check the court's website to see if you're still needed."], servedOn: "", method: "", count: 1, done: false });
    if (t.missed && t.hearingOn) out.push({ id: "jdy-hearing", type: "deadline", kind: "jury-duty", title: "Court date about missed jury duty", due: t.hearingOn, rule: "Date on the notice", steps: ["Bring the summons and proof of why you missed it."], servedOn: t.missedNoticeOn, method: "", count: 1, done: false });
    return out;
  }

  return { REQUESTS, ANSWERS, REASONS, TAG, read, set, attachProof, serveOn, warnings, requestHtml, employerHtml, missedHtml, deadlineEntries };
});
