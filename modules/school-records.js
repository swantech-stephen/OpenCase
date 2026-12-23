// School records request and correction (FERPA) (#1042): parents, and students 18 or older or in college, can see
// education records within 45 days of asking, ask the school to amend records they believe are inaccurate,
// misleading or a privacy violation, get a hearing if the school refuses, and put a statement in the file if the
// hearing goes against them; a complaint to the Student Privacy Policy Office is generally due within 180 days of the
// violation or of learning of it. Keeps the student, school and district, requests R1.. (date asked, what, date
// received), disputed records D1.. (record, why wrong, correction asked, the school's answer, hearing date, statement
// filed), disclosures without consent, and documents (exhibits). Flags requests past 45 days, a refusal without a
// hearing, a hearing lost with no statement filed and the complaint window. Drafts a records request, a request to
// amend, a hearing request and a complaint.
//
//   caseData.schoolRecords = { student, school, district, adultStudent, disclosedOn, disclosure,
//     requests: [{ id, askedOn, what, receivedOn }], disputes: [{ id, record, why, asked, answer, hearingOn, statementFiled }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.SchoolRecords) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SchoolRecords = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";

  const ANSWERS = { waiting: "Waiting", amended: "Amended", refused: "Refused", hearingLost: "Refused after hearing" };
  const TAG = "school-records";
  const ACCESS_DAYS = 45;
  const COMPLAINT_DAYS = 180;
  const next = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  function read(caseData) {
    const s = caseData && caseData.schoolRecords && typeof caseData.schoolRecords === "object" ? caseData.schoolRecords : {};
    return { student: str(s.student), school: str(s.school), district: str(s.district), adultStudent: s.adultStudent === true, disclosedOn: date(s.disclosedOn), disclosure: str(s.disclosure),
      requests: (Array.isArray(s.requests) ? s.requests : []).filter(x => x && x.id).map(x => ({ id: str(x.id), askedOn: date(x.askedOn), what: str(x.what), receivedOn: date(x.receivedOn) })),
      disputes: (Array.isArray(s.disputes) ? s.disputes : []).filter(x => x && x.id).map(x => ({ id: str(x.id), record: str(x.record), why: str(x.why), asked: str(x.asked),
        answer: ANSWERS[x.answer] ? x.answer : "waiting", hearingOn: date(x.hearingOn), statementFiled: x.statementFiled === true })),
      docs: uids(s.docs) };
  }
  const save = (caseData, s) => { caseData.schoolRecords = s; return s; };

  function set(caseData, f = {}) {
    const s = read(caseData);
    if ("disclosedOn" in f && str(f.disclosedOn) && !ISO.test(str(f.disclosedOn))) return { error: "disclosedOn should be YYYY-MM-DD." };
    for (const k of ["student", "school", "district", "disclosedOn", "disclosure"]) if (k in f) s[k] = str(f[k]);
    if ("adultStudent" in f) s.adultStudent = yes(f.adultStudent);
    return { record: save(caseData, s) };
  }
  function addRequest(caseData, f = {}) {
    if (!ISO.test(str(f.askedOn))) return { error: "askedOn should be YYYY-MM-DD." };
    if (str(f.receivedOn) && !ISO.test(str(f.receivedOn))) return { error: "receivedOn should be YYYY-MM-DD." };
    const s = read(caseData), x = { id: next(s.requests, "R"), askedOn: str(f.askedOn), what: str(f.what) || "All education records", receivedOn: str(f.receivedOn) };
    s.requests.push(x); save(caseData, s); return { item: x };
  }
  function updateRequest(caseData, id, f = {}) {
    const s = read(caseData), x = s.requests.find(y => y.id === id);
    if (!x) return { error: `No request ${id}.` };
    if ("receivedOn" in f && str(f.receivedOn) && !ISO.test(str(f.receivedOn))) return { error: "receivedOn should be YYYY-MM-DD." };
    for (const k of ["what", "receivedOn"]) if (k in f) x[k] = str(f[k]);
    save(caseData, s); return { item: x };
  }
  function addDispute(caseData, f = {}) {
    if (!str(f.record)) return { error: "Say which record is wrong." };
    if (str(f.answer) && !ANSWERS[f.answer]) return { error: `answer is one of ${Object.keys(ANSWERS).join(", ")}.` };
    if (str(f.hearingOn) && !ISO.test(str(f.hearingOn))) return { error: "hearingOn should be YYYY-MM-DD." };
    const s = read(caseData), x = { id: next(s.disputes, "D"), record: str(f.record), why: str(f.why), asked: str(f.asked), answer: str(f.answer) || "waiting", hearingOn: str(f.hearingOn), statementFiled: yes(f.statementFiled) };
    s.disputes.push(x); save(caseData, s); return { item: x };
  }
  function updateDispute(caseData, id, f = {}) {
    const s = read(caseData), x = s.disputes.find(y => y.id === id);
    if (!x) return { error: `No record dispute ${id}.` };
    if ("answer" in f && str(f.answer) && !ANSWERS[f.answer]) return { error: `answer is one of ${Object.keys(ANSWERS).join(", ")}.` };
    if ("hearingOn" in f && str(f.hearingOn) && !ISO.test(str(f.hearingOn))) return { error: "hearingOn should be YYYY-MM-DD." };
    for (const k of ["record", "why", "asked", "hearingOn"]) if (k in f) x[k] = str(f[k]);
    if ("answer" in f) x.answer = str(f.answer) || "waiting";
    if ("statementFiled" in f) x.statementFiled = yes(f.statementFiled);
    save(caseData, s); return { item: x };
  }
  function remove(caseData, id) {
    const s = read(caseData), key = /^R/.test(id) ? "requests" : "disputes", n = s[key].length;
    s[key] = s[key].filter(y => y.id !== id);
    if (s[key].length === n) return { error: `No item ${id}.` };
    save(caseData, s); return { ok: true };
  }
  function attachDocs(caseData, list) { const s = read(caseData); s.docs = uids([...s.docs, ...(list || [])]); save(caseData, s); return s.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const s = read(caseData);
    const requests = s.requests.map(r => ({ ...r, dueOn: r.askedOn ? addDays(r.askedOn, ACCESS_DAYS) : "", late: !r.receivedOn && !!r.askedOn && today > addDays(r.askedOn, ACCESS_DAYS) }));
    const complaintBy = s.disclosedOn ? addDays(s.disclosedOn, COMPLAINT_DAYS) : "";
    return { requests, late: requests.filter(r => r.late).length, refusedNoHearing: s.disputes.filter(d => d.answer === "refused" && !d.hearingOn).length,
      noStatement: s.disputes.filter(d => d.answer === "hearingLost" && !d.statementFiled).length, complaintBy, complaintPassed: !!complaintBy && today > complaintBy,
      openRequests: requests.filter(r => !r.receivedOn && r.askedOn && today <= r.dueOn) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!s.student || !s.school) out.push("Enter the student and the school.");
    if (A.late) out.push(`${A.late} records request${A.late === 1 ? " is" : "s are"} past the ${ACCESS_DAYS} days FERPA allows. Follow up in writing, then a complaint to the Student Privacy Policy Office is an option.`);
    if (A.refusedNoHearing) out.push(`The school refused to amend ${A.refusedNoHearing} record${A.refusedNoHearing === 1 ? "" : "s"} without a hearing. You have the right to ask for one; send the hearing request.`);
    if (A.noStatement) out.push("After losing the hearing you can place a statement in the record explaining why you disagree; the school must keep it with the record and disclose it whenever the record is disclosed.");
    if (s.disclosedOn) out.push(A.complaintPassed ? `A complaint about the disclosure on ${longDate(s.disclosedOn)} was generally due within ${COMPLAINT_DAYS} days (${longDate(A.complaintBy)}); the office can extend for good cause.` : `A complaint about the disclosure on ${longDate(s.disclosedOn)} is generally due by ${longDate(A.complaintBy)} (${COMPLAINT_DAYS} days).`);
    if (s.adultStudent) out.push("At 18 or in college the rights belong to the student; a parent needs the student's written consent unless the student is a tax dependent.");
    out.push("FERPA covers schools that get federal funding. Grades can't be challenged through the amendment process, only whether they were recorded correctly.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = x => `<p>${x}</p>`;
  const who = s => (s.adultStudent ? "I am the eligible student" : `I am the parent of ${esc(s.student) || "[student]"}`);
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, student's date of birth or ID]")}`);
  const head = (s, today, re) => p(longDate(today)) + p(`To: Records custodian, ${esc(s.school) || "[school]"}${s.district ? `, ${esc(s.district)}` : ""}`) + p(`Re: ${re}, ${esc(s.student) || "[student]"}`);

  function requestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData);
    return head(s, today, "Request to inspect education records (FERPA)")
      + p(`${who(s)}. Under the Family Educational Rights and Privacy Act, I ask to inspect and review all education records the school and district keep about the student, including the cumulative file, discipline and attendance records, evaluations, special education records, emails and notes kept in the student's file, and the record of who has asked for or received the records.`)
      + p(`Please make them available within ${ACCESS_DAYS} days and tell me the cost of copies.`) + sign(name);
  }
  function amendHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData), list = s.disputes.filter(d => d.answer === "waiting" || d.answer === "refused");
    return head(s, today, "Request to amend education records (FERPA)")
      + p(`${who(s)}. I ask the school to amend these records, which I believe are inaccurate, misleading or in violation of the student's privacy:`)
      + `<ul>${(list.length ? list : [{ record: "[record]" }]).map(d => `<li>${esc(d.record)}${d.why ? `: ${esc(d.why)}` : ""}${d.asked ? `. Correction asked: ${esc(d.asked)}` : ""}</li>`).join("")}</ul>`
      + p("If you decide not to amend them, please tell me in writing and of my right to a hearing.") + sign(name);
  }
  function hearingHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData), list = s.disputes.filter(d => d.answer === "refused");
    return head(s, today, "Request for a FERPA hearing")
      + p(`${who(s)}. The school refused to amend the following records. I ask for a hearing under 34 C.F.R. § 99.21:`)
      + `<ul>${(list.length ? list : [{ record: "[record]" }]).map(d => `<li>${esc(d.record)}${d.why ? `: ${esc(d.why)}` : ""}</li>`).join("")}</ul>`
      + p("Please give me reasonable advance notice of the date, time and place, and let me present evidence and bring someone to help me.") + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData), A = analysis(caseData, { today }), issues = [];
    for (const r of A.requests.filter(x => x.late)) issues.push(`Records request of ${longDate(r.askedOn)} (${esc(r.what)}) not answered within ${ACCESS_DAYS} days.`);
    for (const d of s.disputes.filter(x => x.answer === "refused" && !x.hearingOn)) issues.push(`Request to amend "${esc(d.record)}" refused without offering a hearing.`);
    if (s.disclosedOn) issues.push(`Records disclosed without consent on ${longDate(s.disclosedOn)}${s.disclosure ? `: ${esc(s.disclosure)}` : ""}.`);
    return p(longDate(today)) + p("To: Student Privacy Policy Office, U.S. Department of Education") + p(`Re: FERPA complaint against ${esc(s.school) || "[school]"}${s.district ? `, ${esc(s.district)}` : ""}`)
      + p(`${who(s)}.`) + `<ul>${(issues.length ? issues : ["[what happened]"]).map(x => `<li>${x}</li>`).join("")}</ul>` + p("Copies of my letters and the school's answers are enclosed.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), A = analysis(caseData, { today }), out = [];
    for (const r of A.openRequests) out.push({ id: `fer-${r.id}`, type: "deadline", kind: "school-records", title: `School records due (${r.id})`, due: r.dueOn,
      rule: `${ACCESS_DAYS} days from the request (34 C.F.R. § 99.10)`, steps: ["If nothing arrives, follow up in writing."], servedOn: r.askedOn, method: "", count: 1, done: false });
    if (A.complaintBy && !A.complaintPassed) out.push({ id: "fer-complaint", type: "deadline", kind: "school-records", title: "FERPA complaint window ends", due: A.complaintBy,
      rule: `${COMPLAINT_DAYS} days from the disclosure or learning of it (34 C.F.R. § 99.64)`, steps: ["File with the Student Privacy Policy Office before then."], servedOn: s.disclosedOn, method: "", count: 1, done: false });
    return out;
  }

  return { ANSWERS, TAG, ACCESS_DAYS, read, set, addRequest, updateRequest, addDispute, updateDispute, remove, attachDocs, analysis, warnings, requestHtml, amendHtml, hearingHtml, complaintHtml, deadlineEntries };
});
