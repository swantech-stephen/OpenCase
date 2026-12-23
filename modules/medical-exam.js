// Medical and mental examinations (issue #659): when a party's physical or mental condition is in controversy the
// other side may get an examination by agreement or by court order for good cause (Fed. R. Civ. P. 35(a);
// O.C.G.A. § 9-11-35). The order must set the time, place, manner, conditions, scope and examiner. Tracks each
// exam and its conditions, checks what's not settled, and drafts a stipulation, a motion for a protective order
// limiting it, and the request for the examiner's report afterward (Rule 35(b)). Pure logic shared with the tests.
//
//   caseData.medicalExams = [{ id: "ME1", examinee, examiner, specialty, kind: "physical"|"mental", condition, status,
//                              date, time, place, hours, scope, tests, observer, recording, reportRequestedOn, reportReceivedOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MedicalExam = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const RULES = {
    US: { exam: "Fed. R. Civ. P. 35(a)", report: "Fed. R. Civ. P. 35(b)", protect: "Fed. R. Civ. P. 26(c)" },
    GA: { exam: "O.C.G.A. § 9-11-35(a)", report: "O.C.G.A. § 9-11-35(b)", protect: "O.C.G.A. § 9-11-26(c)" }
  };
  const law = l => RULES[str(l).toUpperCase()] || RULES.US;
  const STATUSES = { requested: "Requested", agreed: "Agreed", ordered: "Ordered by the court", objected: "Objected", done: "Done" };
  const KINDS = { physical: "Physical", mental: "Mental" };

  const list = caseData => (Array.isArray(caseData.medicalExams) ? caseData.medicalExams : (caseData.medicalExams = []));
  const find = (caseData, id) => list(caseData).find(e => str(e.id).toLowerCase() === str(id).trim().toLowerCase()) || null;

  function clean(f) {
    return {
      examinee: str(f.examinee).trim().slice(0, 200), examiner: str(f.examiner).trim().slice(0, 200), specialty: str(f.specialty).trim().slice(0, 200),
      kind: KINDS[f.kind] ? f.kind : "physical", condition: str(f.condition).trim().slice(0, 1000), status: STATUSES[f.status] ? f.status : "requested",
      date: iso(f.date), time: str(f.time).trim().slice(0, 40), place: str(f.place).trim().slice(0, 300),
      hours: Number(f.hours) > 0 ? Math.round(Number(f.hours) * 2) / 2 : 0, scope: str(f.scope).trim().slice(0, 1500), tests: str(f.tests).trim().slice(0, 1500),
      observer: str(f.observer).trim().slice(0, 200), recording: f.recording === true || f.recording === "true" || f.recording === "on",
      reportRequestedOn: iso(f.reportRequestedOn), reportReceivedOn: iso(f.reportReceivedOn)
    };
  }
  function add(caseData, fields = {}) {
    const c = clean(fields);
    if (!c.examinee) return { error: "Name the person to be examined." };
    const n = list(caseData).reduce((m, e) => Math.max(m, Number(str(e.id).replace(/\D/g, "")) || 0), 0) + 1;
    const e = { id: `ME${n}`, ...c };
    list(caseData).push(e);
    return { exam: e };
  }
  function edit(caseData, id, fields = {}) {
    const e = find(caseData, id);
    if (!e) return { error: `No exam ${id}.` };
    const c = clean({ ...e, ...fields });
    if (!c.examinee) return { error: "Name the person to be examined." };
    Object.assign(e, c);
    return { exam: e };
  }

  /** The conditions an order or stipulation should settle that this one doesn't yet */
  function missing(e) {
    const out = [];
    if (!e.condition) out.push("State the condition in controversy; the exam should be limited to it.");
    if (!e.examiner) out.push("Name the examiner and their specialty; the rule calls for a suitably licensed or certified examiner.");
    if (!e.date || !e.place) out.push("Set the date, time and place.");
    if (!e.hours) out.push("Limit how long it may last.");
    if (!e.scope) out.push("Describe the scope: what the examiner may examine and ask about.");
    if (e.kind === "mental" && !e.tests) out.push("For a mental exam, list the tests allowed (or that none beyond an interview are).");
    if (!e.observer) out.push("Decide whether someone (a support person, a lawyer) may attend; courts differ.");
    if (e.status === "done" && !e.reportRequestedOn) out.push(`Ask for the examiner's written report. Asking for it waives privilege over other exams of the same condition (Rule 35(b)(4); in Georgia, § 9-11-35(b)).`);
    return out;
  }

  const conditions = e => `<ol>
      <li>Examiner: ${esc(e.examiner || "[name]")}${e.specialty ? `, ${esc(e.specialty)}` : ""}.</li>
      <li>Date, time and place: ${esc(e.date || "[date]")}${e.time ? ` at ${esc(e.time)}` : ""}, ${esc(e.place || "[place]")}.</li>
      <li>Length: no more than ${e.hours ? `${e.hours} hour${e.hours === 1 ? "" : "s"}` : "[ ] hours"}, including breaks.</li>
      <li>Scope: limited to ${esc(e.condition || "[the condition in controversy]")}${e.scope ? `: ${esc(e.scope)}` : ""}. No questions about liability or the events of the case beyond what the examination needs.</li>
      ${e.kind === "mental" ? `<li>Tests: ${esc(e.tests || "an interview only; no other testing")}.</li>` : `<li>No invasive or painful procedures, and no blood draws or imaging, unless listed here: ${esc(e.tests || "none")}.</li>`}
      <li>Attendance: ${esc(e.observer || "[who may attend]")}.</li>
      <li>Recording: ${e.recording ? "the examination may be audio-recorded" : "no recording unless the parties agree in writing"}.</li>
      <li>The examiner will give a copy of a detailed written report, with the findings, test results, diagnoses and conclusions, to ${esc(e.examinee)} on request.</li>
    </ol>`;

  function stipulationHtml(e, { law: l = "US", role = "Plaintiff", other = "Defendant" } = {}) {
    return `<p>${esc(role)} and ${esc(other)} stipulate under ${esc(law(l).exam)} that ${esc(e.examinee)} will attend a ${esc(KINDS[e.kind].toLowerCase())} examination on these conditions:</p>${conditions(e)}
      <p>Agreed by the parties:</p><p>______________________________<br>${esc(role)}</p><p>______________________________<br>${esc(other)}</p>`;
  }

  function protectiveMotionHtml(e, { law: l = "US", role = "Plaintiff", other = "Defendant", reasons = "" } = {}) {
    const r = law(l);
    return `<p>${esc(role)} moves under ${esc(r.protect)} and ${esc(r.exam)} for a protective order setting the conditions of the ${esc(KINDS[e.kind].toLowerCase())} examination of ${esc(e.examinee)} that ${esc(other)} seeks.</p>
      <p>An examination may be ordered only for good cause, of a condition actually in controversy, and the order must state the time, place, manner, conditions and scope of the examination and the person who will perform it.</p>
      ${e.condition ? `<p>The condition in controversy is ${esc(e.condition)}. The examination should go no further.</p>` : ""}
      ${reasons ? `<p>${esc(reasons)}</p>` : ""}
      <p>${esc(role)} asks the Court to order that any examination proceed only on these conditions:</p>${conditions(e)}`;
  }

  function reportRequestHtml(e, { law: l = "US", sender = "", to = "", caseName = "" } = {}) {
    return `<p>${esc(to || "Counsel")}</p><p>Re: ${esc(caseName)}: examination of ${esc(e.examinee)}${e.date ? ` on ${esc(e.date)}` : ""}</p>
      <p>Under ${esc(law(l).report)}, please provide a copy of the examiner's detailed written report, setting out the findings, including diagnoses, conclusions and the results of any tests, together with the reports of all earlier examinations of the same condition.</p>
      <p>Sincerely,<br>${esc(sender)}</p>`;
  }

  /** The exam day, and a reminder to ask for the report a week after */
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    list(caseData).forEach(e => {
      if (e.date && e.date >= today && e.status !== "done" && e.status !== "objected") out.push({ id: `med-exam-${e.id}`, type: "event", kind: "medical-exam", title: `${KINDS[e.kind]} examination of ${e.examinee}`, due: e.date,
        rule: "The date set by agreement or order", steps: [e.place ? `At ${e.place}${e.time ? `, ${e.time}` : ""}.` : "Confirm the place and time.", "Bring ID; follow the agreed conditions."], servedOn: "", method: "", count: 1, done: false });
      if (e.date && !e.reportRequestedOn && !e.reportReceivedOn) {
        const due = addDays(e.date, 7);
        if (due >= today) out.push({ id: `med-exam-report-${e.id}`, type: "discovery", kind: "medical-exam-report", title: `Ask for the examiner's report (${e.examinee})`, due,
          rule: "A reminder, not a court deadline (Rule 35(b))", steps: ["Ask in writing for the examiner's report."], servedOn: e.date, method: "", count: 1, done: false });
      }
    });
    return out;
  }

  return { RULES, STATUSES, KINDS, list, find, add, edit, missing, stipulationHtml, protectiveMotionHtml, reportRequestHtml, deadlineEntries };
});
