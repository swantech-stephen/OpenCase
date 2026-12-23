// Special education (#837). A parent asking a school for help for a child with a disability: an evaluation, an IEP
// (Individuals with Disabilities Education Act) or a 504 plan (Section 504 of the Rehabilitation Act). Requests should be
// in writing and dated; the school's deadlines run from them. This keeps the child and school, the requests and their
// dates, a log of meetings and calls, and drafts the requests, a letter disagreeing with a decision and a complaint
// outline. Kept as:
//
//   caseData.specialEducation = { state, child, grade, school, district, concerns, plan: none|iep|504,
//     evalRequestedOn, consentOn, evalDays (number), recordsAskedOn, meetingAskedOn, lastIepOn, lastEvalOn,
//     decisionOn, disagreedOn, log: [{ id, date, kind: meeting|call|email|letter|decision, note }] }
//
// Pure logic with no DOM code, shared by the browser (window.SpecialEducation) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SpecialEducation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  // Evaluation timelines: federal default is 60 days from consent (34 C.F.R. § 300.301(c)); a state may set its own,
  // and some count school days. These are starting points; the user can enter the state's number.
  const STATES = {
    GA: { name: "Georgia", evalNote: "Georgia: 60 calendar days from consent (Ga. Comp. R. & Regs. 160-4-7-.04)." },
    FL: { name: "Florida", evalNote: "Florida counts 60 school days from consent (Fla. Admin. Code 6A-6.0331); calendar dates here are an estimate." },
    TX: { name: "Texas", evalNote: "Texas counts 45 school days from consent (Tex. Educ. Code § 29.004); calendar dates here are an estimate." },
    CA: { name: "California", evalNote: "California: 60 days from consent, not counting school breaks over 5 days (Cal. Educ. Code § 56043)." },
    NC: { name: "North Carolina", evalNote: "North Carolina: 90 days from the written referral to the eligibility decision and placement (Policies Governing Services for Children with Disabilities, NC 1503-2.2)." },
    US: { name: "Another state", evalNote: "Federal default: 60 days from consent unless the state sets its own timeline." }
  };
  const PLANS = { none: "No plan yet", iep: "IEP", "504": "504 plan" };
  const LOG_KINDS = { meeting: "Meeting", call: "Call", email: "Email", letter: "Letter", decision: "School decision" };
  const TEXT = ["child", "grade", "school", "district", "concerns"];
  const DATES = ["evalRequestedOn", "consentOn", "recordsAskedOn", "meetingAskedOn", "lastIepOn", "lastEvalOn", "decisionOn", "disagreedOn"];
  const RECORDS_DAYS = 45;   // 34 C.F.R. § 300.613: without unnecessary delay, before a meeting or hearing, never more than 45 days
  const STATE_COMPLAINT_YEARS = 1; // 34 C.F.R. § 300.153(c)
  const DUE_PROCESS_YEARS = 2;     // 34 C.F.R. § 300.507(a)(2), unless the state sets its own
  const OCR_DAYS = 180;      // Office for Civil Rights complaint (504): within 180 days of the act

  const id = () => Math.random().toString(36).slice(2, 10);
  function read(caseData) {
    const t = caseData && caseData.specialEducation && typeof caseData.specialEducation === "object" ? caseData.specialEducation : {};
    const out = { state: STATES[t.state] ? t.state : "", plan: PLANS[t.plan] ? t.plan : "", evalDays: Number(t.evalDays) > 0 ? Math.round(Number(t.evalDays)) : 0,
      log: Array.isArray(t.log) ? t.log.filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), date: ISO.test(str(x.date)) ? str(x.date) : "", kind: LOG_KINDS[x.kind] ? x.kind : "meeting", note: str(x.note) })).sort((a, b) => a.date.localeCompare(b.date)) : [] };
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const store = c => { if (!c.specialEducation || typeof c.specialEducation !== "object") c.specialEducation = {}; return c.specialEducation; };
  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (f.plan && !PLANS[f.plan]) return { error: `Plan is one of: ${Object.keys(PLANS).join(", ")}.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if (f.evalDays !== undefined && f.evalDays !== "" && !(Number(f.evalDays) >= 0)) return { error: "Evaluation days should be a number." };
    const t = store(caseData);
    for (const k of TEXT.concat(DATES, ["state", "plan"])) if (f[k] !== undefined) t[k] = str(f[k]);
    if (f.evalDays !== undefined) t.evalDays = Number(f.evalDays) > 0 ? Math.round(Number(f.evalDays)) : 0;
    return { child: read(caseData) };
  }
  function addLog(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Date should be YYYY-MM-DD." };
    if (f.kind && !LOG_KINDS[f.kind]) return { error: `Kind is one of: ${Object.keys(LOG_KINDS).join(", ")}.` };
    if (!str(f.note)) return { error: "Say what happened." };
    const t = store(caseData); if (!Array.isArray(t.log)) t.log = [];
    const e = { id: id(), date: str(f.date), kind: f.kind || "meeting", note: str(f.note) };
    t.log.push(e);
    return { entry: e };
  }
  function removeLog(caseData, entryId) {
    const t = store(caseData), n = (t.log || []).length;
    t.log = (t.log || []).filter(x => x && x.id !== entryId);
    return t.log.length < n ? { ok: true } : { error: "No such entry." };
  }

  function dates(caseData) {
    const t = read(caseData), days = t.evalDays || 60, act = t.disagreedOn || t.decisionOn;
    return {
      evalDays: days,
      evalBy: t.consentOn ? addDays(t.consentOn, days) : "",
      recordsBy: t.recordsAskedOn ? addDays(t.recordsAskedOn, RECORDS_DAYS) : "",
      annualReviewBy: t.lastIepOn ? addYears(t.lastIepOn, 1) : "",
      reevalBy: t.lastEvalOn ? addYears(t.lastEvalOn, 3) : "",
      stateComplaintUntil: act ? addYears(act, STATE_COMPLAINT_YEARS) : "",
      dueProcessUntil: act ? addYears(act, DUE_PROCESS_YEARS) : "",
      ocrUntil: act ? addDays(act, OCR_DAYS) : ""
    };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], d = dates(caseData), out = [];
    if (!t.evalRequestedOn && t.plan !== "iep" && t.plan !== "504") out.push("Ask for an evaluation in writing, dated, and keep a copy. A phone call or a conversation at pickup may not start the school's clock.");
    if (t.evalRequestedOn && !t.consentOn) out.push("The evaluation timeline usually starts when you sign the school's consent form. If the school hasn't sent one, ask for it, or for prior written notice explaining why it won't evaluate.");
    if (d.evalBy) out.push(`Evaluation due around ${longDate(d.evalBy)} (${d.evalDays} days from consent${t.evalDays ? "" : ", the federal default"}).${d.evalBy < today ? " That date has passed; ask the school in writing for the date it will be finished." : ""}`);
    if (s) out.push(s.evalNote);
    if (d.recordsBy) out.push(`Records asked for ${longDate(t.recordsAskedOn)}: the school must provide them without unnecessary delay, before any IEP meeting or hearing, and within 45 days (around ${longDate(d.recordsBy)}).`);
    if (!t.recordsAskedOn) out.push("Ask for your child's full educational record, including evaluations, test protocols, discipline and emails about your child. You have a right to review it.");
    if (d.annualReviewBy) out.push(`The IEP must be reviewed at least once a year: by about ${longDate(d.annualReviewBy)}.`);
    if (d.reevalBy) out.push(`A reevaluation is due at least every 3 years: by about ${longDate(d.reevalBy)}. You can ask for one sooner (generally not more than once a year).`);
    if (t.decisionOn && !t.disagreedOn) out.push("When the school refuses or changes something, it must give prior written notice explaining why. If you disagree, say so in writing.");
    if (t.disagreedOn || t.decisionOn) {
      out.push("If you disagree with the school's evaluation, you can ask for an independent educational evaluation (IEE) at public expense; the school must pay or ask for a hearing.");
      out.push(`Ways to challenge: a state complaint (within 1 year, around ${longDate(d.stateComplaintUntil)}), mediation, or a due process complaint (usually within 2 years, around ${longDate(d.dueProcessUntil)}; some states are shorter). During a due process case, the child usually stays in the current placement ("stay put").`);
      if (t.plan === "504" || t.plan === "none" || !t.plan) out.push(`For a 504 plan or disability discrimination, a complaint to the US Department of Education's Office for Civil Rights is due within 180 days (around ${longDate(d.ocrUntil)}).`);
    }
    if (!t.log.length) out.push("Keep a log of every meeting, call and email: date, who was there, what was said and what was promised.");
    out.push("Your state's Parent Training and Information Center helps families for free; ask the school or search for the PTI in your state.");
    return out;
  }

  const sign = (t, name) => `<p>Sincerely,<br><br>${esc(name || "[Parent's name]")}<br>Parent of ${esc(t.child || "[child]")}<br>[Phone and email]</p>`;
  const to = t => `<p>${esc(t.school || "[School]")}${t.district ? `<br>${esc(t.district)}` : ""}<br>Attn: Principal and Special Education Coordinator</p>`;
  const reLine = (t, what) => `<p><strong>Re: ${what}, ${esc(t.child || "[child's name]")}${t.grade ? `, grade ${esc(t.grade)}` : ""}</strong></p>`;
  function evalRequestHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p>${to(t)}${reLine(t, "Request for a full evaluation for special education and related services")}
<p>I am writing to ask that my child be evaluated in all areas of suspected disability for special education and related services under the Individuals with Disabilities Education Act and for accommodations under Section 504.</p>
<p>My concerns: ${esc(t.concerns || "[what you've seen at home and at school, grades, reports from teachers or doctors]")}.</p>
<p>Please send me the consent form and a description of the evaluations you propose, or prior written notice if you decline. Please also tell me who to contact with questions.</p>
${sign(t, name)}`;
  }
  function recordsRequestHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p>${to(t)}${reLine(t, "Request for educational records")}
<p>Under the Family Educational Rights and Privacy Act and the IDEA, I ask for a copy of my child's complete educational record, including:</p>
<ol><li>All evaluations, test scores and test protocols, and reports.</li><li>Any IEP or 504 plan, drafts, and meeting notes.</li>
<li>Progress reports, report cards and attendance.</li><li>Discipline records.</li><li>Emails and other communications about my child.</li></ol>
<p>Please provide them before any meeting and within 45 days.</p>
${sign(t, name)}`;
  }
  function meetingRequestHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p>${to(t)}${reLine(t, `Request for ${t.plan === "504" ? "a 504" : "an IEP"} meeting`)}
<p>I ask for ${t.plan === "504" ? "a 504" : "an IEP"} team meeting to discuss: ${esc(t.concerns || "[the concerns, what isn't working, what you want to change]")}.</p>
<p>Please propose dates within the next two weeks, and send any new evaluations, data or draft documents at least a few days before the meeting.</p>
${sign(t, name)}`;
  }
  function disagreeHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p>${to(t)}${reLine(t, "Disagreement with the school's decision")}
<p>On ${t.decisionOn ? esc(longDate(t.decisionOn)) : "[date]"}, the school [describe the decision: refused an evaluation, found my child not eligible, changed services, proposed a placement].</p>
<p>I disagree because: [your reasons, with what you've seen and any reports].</p>
<p>I ask for: [prior written notice explaining the decision; an independent educational evaluation at public expense; a meeting; a change in services]. I do not agree to the change, and I ask that current services continue.</p>
${sign(t, name)}`;
  }
  function complaintOutlineHtml(caseData) {
    const t = read(caseData), d = dates(caseData);
    return `<h2>Complaint outline: ${esc(t.child || "[child]")}</h2>
<ul>
<li><strong>Child and school:</strong> ${esc(t.child || "[name]")}, ${esc(t.grade ? `grade ${t.grade}` : "[grade]")}, ${esc(t.school || "[school]")}${t.district ? `, ${esc(t.district)}` : ""}.</li>
<li><strong>Plan:</strong> ${esc(PLANS[t.plan] || "[none, IEP or 504]")}.</li>
<li><strong>What the school did or didn't do:</strong> [the violation, for example didn't evaluate on time, didn't follow the IEP, no prior written notice].</li>
<li><strong>Timeline:</strong></li>
</ul>
<table border="1" cellpadding="4" style="border-collapse: collapse;"><tr><th>Date</th><th>What happened</th></tr>
${[["evalRequestedOn", "Asked for an evaluation"], ["consentOn", "Signed consent"], ["recordsAskedOn", "Asked for records"], ["meetingAskedOn", "Asked for a meeting"], ["decisionOn", "School's decision"], ["disagreedOn", "Disagreed in writing"]].filter(([k]) => t[k]).map(([k, l]) => ({ date: t[k], note: l })).concat(t.log.map(x => ({ date: x.date, note: `${LOG_KINDS[x.kind]}: ${x.note}` }))).sort((a, b) => a.date.localeCompare(b.date)).map(x => `<tr><td>${esc(x.date)}</td><td>${esc(x.note)}</td></tr>`).join("") || "<tr><td colspan=\"2\">[Add dates]</td></tr>"}
</table>
<ul>
<li><strong>What you want:</strong> [an evaluation, services, compensatory services for time lost, a change in placement].</li>
<li><strong>Where to file:</strong> state complaint to the state education agency${d.stateComplaintUntil ? ` (by about ${esc(longDate(d.stateComplaintUntil))})` : ""}; due process complaint${d.dueProcessUntil ? ` (by about ${esc(longDate(d.dueProcessUntil))})` : ""}; for 504, the Office for Civil Rights${d.ocrUntil ? ` (by about ${esc(longDate(d.ocrUntil))})` : ""}.</li>
</ul>
<p><em>Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "special-education", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
    push("sped-eval", `Evaluation due${t.child ? `: ${t.child}` : ""}`, d.evalBy, `${d.evalDays} days from consent`);
    push("sped-records", "School records due", d.recordsBy, "34 C.F.R. § 300.613: within 45 days");
    push("sped-annual", "Annual IEP review due", d.annualReviewBy, "At least once a year");
    push("sped-ocr", "Office for Civil Rights complaint window ends", (t.disagreedOn || t.decisionOn) && t.plan !== "iep" ? d.ocrUntil : "", "180 days from the act");
    return out;
  }

  return { STATES, PLANS, LOG_KINDS, RECORDS_DAYS, read, set, addLog, removeLog, dates, warnings, evalRequestHtml, recordsRequestHtml, meetingRequestHtml, disagreeHtml, complaintOutlineHtml, deadlineEntries };
});
