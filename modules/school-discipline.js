// School discipline (#861). A student facing a long suspension, an expulsion or a move to an alternative school:
// the incident, the notice and the charge, the hearing and who decides, the decision and the appeal. Lists the
// due process a school owes before taking a student out of school (Goss v. Lopez, 419 U.S. 565 (1975)) and, for a
// student with an IEP or 504 plan, the manifestation determination review within 10 school days of a change of
// placement (34 C.F.R. § 300.530(e)). Drafts a request for the evidence, a request to postpone, the student's written
// statement and an appeal to the board. Kept as:
//
//   caseData.schoolDiscipline = { action: shortSuspension|longSuspension|expulsion|alternative, student, school,
//     district, grade, plan: ""|iep|504|suspected, incident, charge, codeSection, decider, incidentOn, noticeOn,
//     removalOn, daysOut, hearingOn, recordsAskedOn, evidenceAskedOn, mdrOn, mdrResult: ""|yes|no, decisionOn,
//     result: ""|upheld|reduced|reversed, appealDays, appealFiledOn, notes }
//
// Pure logic with no DOM code, shared by the browser (window.SchoolDiscipline) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SchoolDiscipline = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  // School days counted as weekdays; holidays and breaks are not known here, so the real date can be later.
  const addSchoolDays = (d, n) => { let t = ms(d), left = n; while (left > 0) { t += 86400000; const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) left--; } return new Date(t).toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  const ACTIONS = {
    shortSuspension: { label: "Suspension of 10 school days or fewer", long: false },
    longSuspension: { label: "Suspension of more than 10 school days", long: true },
    expulsion: { label: "Expulsion", long: true },
    alternative: { label: "Move to an alternative school or program", long: true }
  };
  const PLANS = { iep: "Has an IEP (special education)", "504": "Has a 504 plan", suspected: "The school had reason to think the student has a disability" };
  const MDR = { yes: "Yes, the behavior was caused by the disability or by the school not following the plan", no: "No" };
  const RESULTS = { upheld: "Upheld", reduced: "Reduced", reversed: "Reversed or dropped" };
  const TEXT = ["student", "school", "district", "grade", "incident", "charge", "codeSection", "decider", "notes"];
  const DATES = ["incidentOn", "noticeOn", "removalOn", "hearingOn", "recordsAskedOn", "evidenceAskedOn", "mdrOn", "decisionOn", "appealFiledOn"];
  const PREP = [
    "The student's own account, written soon after, in their words",
    "Names of witnesses and what each saw; written statements",
    "Attendance, grades and any prior discipline (or none)",
    "Letters from teachers, coaches, employers or others who know the student",
    "Any video, photos, texts or posts the school relies on: ask to see them",
    "The code of conduct section the school says was broken, and the range of discipline it allows"
  ];

  function num(v, d) { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 && n < 400 ? n : d; }

  function read(caseData) {
    const t = caseData && caseData.schoolDiscipline && typeof caseData.schoolDiscipline === "object" ? caseData.schoolDiscipline : {};
    const out = { action: ACTIONS[t.action] ? t.action : "", plan: PLANS[t.plan] ? t.plan : "", mdrResult: MDR[t.mdrResult] ? t.mdrResult : "",
      result: RESULTS[t.result] ? t.result : "", daysOut: num(t.daysOut, 0), appealDays: num(t.appealDays, 10) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const pick = { action: ACTIONS, plan: PLANS, mdrResult: MDR, result: RESULTS };
    for (const [k, map] of Object.entries(pick)) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of: ${Object.keys(map).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    Object.keys(pick).forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("daysOut" in f) t.daysOut = num(f.daysOut, 0);
    if ("appealDays" in f) t.appealDays = num(f.appealDays, 10);
    caseData.schoolDiscipline = t;
    return { record: t };
  }

  function dates(caseData) {
    const t = read(caseData), out = { mdrBy: "", appealBy: "", servicesFrom: "" };
    if (t.plan && t.removalOn) out.mdrBy = addSchoolDays(t.removalOn, 10);
    if (t.plan && t.removalOn) out.servicesFrom = addSchoolDays(t.removalOn, 10);
    if (t.decisionOn && t.result !== "reversed") out.appealBy = addDays(t.decisionOn, t.appealDays);
    return out;
  }

  function longRemoval(t) { const A = ACTIONS[t.action]; return (A && A.long) || t.daysOut > 10; }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    if (!t.action) out.push("Pick what the school is doing; the process owed depends on how long the student is out.");
    if (t.action === "shortSuspension" && t.daysOut <= 10) out.push("For a suspension of 10 days or fewer, the student is owed notice of the charge, an explanation of the evidence and a chance to tell their side, usually before the suspension starts (Goss v. Lopez).");
    if (longRemoval(t)) out.push("For a longer removal, expect more: written notice of the charges, a hearing before someone who decides fairly, a chance to see the evidence, present witnesses and bring someone with you, and a written decision. Your state law and district policy say exactly what; ask the school for the policy.");
    if (longRemoval(t) && !t.hearingOn) out.push("No hearing date yet. Ask in writing when the hearing is and who will decide.");
    if (t.hearingOn && t.hearingOn >= today && !t.evidenceAskedOn) out.push(`Before the hearing on ${t.hearingOn}, ask in writing for the evidence, the witness statements and the list of witnesses the school will use.`);
    if (t.hearingOn && t.hearingOn < today && !t.decisionOn) out.push("The hearing date has passed. Ask for the written decision.");
    if (!t.recordsAskedOn) out.push("Parents can see the student's education records, including discipline files; the school must allow it within 45 days (34 C.F.R. § 99.10). Ask now.");
    if (t.plan) {
      if (!t.removalOn) out.push("Enter the first day the student was removed; the manifestation review is due within 10 school days of a change of placement.");
      else if (!t.mdrOn) out.push(d.mdrBy < today ? `The manifestation determination review should have been held by about ${d.mdrBy} (10 school days, 34 C.F.R. § 300.530(e)). Ask for it in writing now.` : `The school must hold a manifestation determination review by about ${d.mdrBy} (10 school days; holidays push it later), with you and the relevant IEP or 504 team members.`);
      if (t.mdrResult === "yes") out.push("If the behavior was a manifestation of the disability, the student generally returns to the prior placement and the team does a behavior assessment and plan, unless the case involved weapons, drugs or serious bodily injury (up to 45 school days elsewhere, 34 C.F.R. § 300.530(g)).");
      if (t.mdrResult === "no") out.push("If the team found no manifestation, you can ask for an expedited due process hearing to challenge that (34 C.F.R. § 300.532). The student must still get services after 10 school days out (34 C.F.R. § 300.530(d)).");
      if (t.plan === "suspected") out.push("If the school knew or had reason to know of a disability before the incident (a written concern, a request for evaluation, a teacher's concern), the student can have the same protections (34 C.F.R. § 300.534). Ask for an evaluation in writing.");
    }
    if (d.appealBy) out.push(d.appealBy < today && !t.appealFiledOn ? `The appeal window you entered (${t.appealDays} days) ended ${d.appealBy}. Check the decision letter and district policy; ask anyway.` : !t.appealFiledOn ? `Appeal by ${d.appealBy} (${t.appealDays} days from the decision; check the decision letter for the real time).` : "");
    if (t.charge && !t.codeSection) out.push("Ask which section of the code of conduct the school says was broken and what discipline it allows; compare the charge to its exact words.");
    out.push("If the school is treating the student differently because of race, sex, disability or another protected reason, you can also file a complaint with the U.S. Department of Education's Office for Civil Rights, usually within 180 days. Information, not legal advice.");
    return out.filter(Boolean);
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const who = t => esc(t.student || "[student's name]");
  const head = (t, today, to, re) => p(esc(longDate(today))) + p(`${to}<br>${esc(t.school || "[School]")}${t.district ? `<br>${esc(t.district)}` : ""}`) +
    p(`<strong>Re: ${re}<br>Student: ${who(t)}${t.grade ? `, grade ${esc(t.grade)}` : ""}${t.incidentOn ? `<br>Incident of ${esc(longDate(t.incidentOn))}` : ""}</strong>`);
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Parent or guardian of the student]<br>[Address]<br>[Phone and email]`);

  function evidenceRequestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "[Principal or hearing officer]", "Request for the evidence before the discipline hearing") +
      p(`${who(t)} is charged with ${esc(t.charge || "[the charge]")}${t.codeSection ? ` under ${esc(t.codeSection)} of the code of conduct` : ""}.${t.hearingOn ? ` A hearing is set for ${esc(longDate(t.hearingOn))}.` : ""}`) +
      p("So that we can prepare and respond, please send before the hearing: (1) the written charges and the code of conduct section and policy you rely on; (2) all statements by students, staff or others; (3) any video, photos, messages or other evidence; (4) the names of the witnesses you will call; (5) the student's discipline, attendance and grade records; and (6) the district's procedures for the hearing and for appeal.") +
      p("Please also confirm who will decide, whether we may bring a support person or advocate and present our own witnesses, and how the hearing will be recorded.") +
      (t.plan ? p(`${who(t)} ${esc(PLANS[t.plan].toLowerCase())}. Please schedule the manifestation determination review required by 34 C.F.R. § 300.530(e) and send me notice of it.`) : "") + sign(name);
  }

  function postponeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "[Principal or hearing officer]", "Request to postpone the discipline hearing") +
      p(`I ask that the hearing${t.hearingOn ? ` set for ${esc(longDate(t.hearingOn))}` : ""} be postponed to a date at least [number] days after we receive the evidence, because [we have not yet received the evidence and witness list / we need time to obtain records and witness statements / a parent cannot attend that day].`) +
      p("I ask that the student be allowed to attend school, or receive schoolwork and instruction, until the hearing is held. I am available on these dates: [dates].") + sign(name);
  }

  function statementHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p(`<strong>Written statement of ${who(t)}${t.incidentOn ? ` about ${esc(longDate(t.incidentOn))}` : ""}</strong>`) +
      p("[In the student's own words: where they were, who was there, what happened first, what they did and said, what others did and said, and what happened afterward. Be specific and stick to what the student saw and heard.]") +
      p("[What the student wants the decision maker to know: their record, what they have learned, and what would help them do well.]") +
      p("I have read this statement and it is true to the best of my memory.") + p(`${who(t)}<br>Date: ____________`) +
      (name ? p(`Reviewed with: ${esc(name)}`) : "");
  }

  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = ACTIONS[t.action];
    return head(t, today, "Board of Education", "Appeal of discipline decision") +
      p(`I appeal the decision${t.decisionOn ? ` dated ${esc(longDate(t.decisionOn))}` : ""} imposing ${esc(A ? A.label.toLowerCase() : "[the discipline]")} on ${who(t)}${t.charge ? ` for ${esc(t.charge)}` : ""}.`) +
      p("The decision should be reversed or reduced because: [1. The evidence does not show the student did what was charged. 2. The student was not given proper notice, the evidence or a fair chance to respond. 3. The discipline is more than the code of conduct allows or than other students received for similar conduct. 4. Other reasons].") +
      (t.plan ? p(`The student ${esc(PLANS[t.plan].toLowerCase())}.${t.mdrResult === "no" ? " We disagree with the finding that the behavior was not a manifestation of the disability." : !t.mdrOn ? " No manifestation determination review was held as required by 34 C.F.R. § 300.530(e)." : ""}`) : "") +
      p("I ask the board to reverse the decision, remove it from the student's record, and allow the student to return to school and make up missed work. I ask to be heard in person and to receive a copy of the record of the hearing.") +
      p("Enclosures: decision letter; student's statement; witness statements; records; letters of support") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "hearing", kind: "school-discipline", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
    if (!t.decisionOn) push("sdx-hearing", "School discipline hearing", t.hearingOn, "Date set by the school");
    if (!t.mdrOn) push("sdx-mdr", "Manifestation determination review due", d.mdrBy, "10 school days from the change of placement (34 C.F.R. § 300.530(e)), counted as weekdays");
    if (!t.appealFiledOn) push("sdx-appeal", "Appeal the school discipline decision", d.appealBy, `${t.appealDays} days from the decision (check district policy)`);
    return out;
  }

  return { ACTIONS, PLANS, MDR, RESULTS, PREP, addSchoolDays, read, set, dates, warnings, evidenceRequestHtml, postponeHtml, statementHtml, appealHtml, deadlineEntries };
});
