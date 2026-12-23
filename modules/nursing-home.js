// Nursing home or assisted living (#846). A family member's care: incidents (falls, pressure injuries, medication
// errors, neglect, abuse, missing belongings), records requests, care plan meetings, reports to the ombudsman, the state
// survey agency and Adult Protective Services, and a discharge notice and its appeal. Kept as:
//
//   caseData.nursingHome = { kind: nursing|assisted, resident, facility, administrator, room, notes, dischargeReason,
//     admittedOn, recordsAskedOn, carePlanAskedOn, ombudsmanOn, surveyOn, apsOn, dischargeNoticeOn, dischargeOn,
//     appealedOn, appealDays (number, from the notice),
//     incidents: [{ id, date, kind, note, injury, toldWho, photos: bool }] }
//
// Pure logic with no DOM code, shared by the browser (window.NursingHome) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NursingHome = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addBusinessDays = (d, n) => { let t = ms(d), left = n; while (left > 0) { t += 86400000; const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) left--; } return new Date(t).toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);

  const KINDS = { nursing: "Nursing home (Medicare or Medicaid)", assisted: "Assisted living or personal care home" };
  const INCIDENTS = { fall: "Fall", pressure: "Bedsore (pressure injury)", medication: "Medication error", neglect: "Neglect (left unattended, not fed or changed)",
    abuse: "Abuse (physical, verbal, sexual)", money: "Money taken or misused", belongings: "Missing belongings", other: "Other" };
  const TEXT = ["resident", "facility", "administrator", "room", "notes", "dischargeReason"];
  const DATES = ["admittedOn", "recordsAskedOn", "carePlanAskedOn", "ombudsmanOn", "surveyOn", "apsOn", "dischargeNoticeOn", "dischargeOn", "appealedOn"];
  const NOTICE_DAYS = 30;         // 42 C.F.R. § 483.15(c)(4): at least 30 days before, with exceptions
  const RECORDS_BUSINESS_DAYS = 2; // 42 C.F.R. § 483.10(g)(2)(ii): copies within 2 working days
  const HIPAA_DAYS = 30;          // 45 C.F.R. § 164.524(b)(2)

  function read(caseData) {
    const t = caseData && caseData.nursingHome && typeof caseData.nursingHome === "object" ? caseData.nursingHome : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "", appealDays: Number(t.appealDays) > 0 ? Math.round(Number(t.appealDays)) : 0,
      incidents: (Array.isArray(t.incidents) ? t.incidents : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), date: ISO.test(str(x.date)) ? str(x.date) : "",
        kind: INCIDENTS[x.kind] ? x.kind : "other", note: str(x.note), injury: str(x.injury), toldWho: str(x.toldWho), photos: !!x.photos })).sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const store = c => { if (!c.nursingHome || typeof c.nursingHome !== "object") c.nursingHome = {}; return c.nursingHome; };
  function set(caseData, f = {}) {
    if (f.kind && !KINDS[f.kind]) return { error: `Kind is one of: ${Object.keys(KINDS).join(", ")}.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if (f.appealDays !== undefined && f.appealDays !== "" && !(Number(f.appealDays) >= 0)) return { error: "Appeal days should be a number." };
    const t = store(caseData);
    for (const k of TEXT.concat(DATES, ["kind"])) if (f[k] !== undefined) t[k] = str(f[k]);
    if (f.appealDays !== undefined) t.appealDays = Number(f.appealDays) > 0 ? Math.round(Number(f.appealDays)) : 0;
    return { record: read(caseData) };
  }
  function addIncident(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Date should be YYYY-MM-DD." };
    if (f.kind && !INCIDENTS[f.kind]) return { error: `Kind is one of: ${Object.keys(INCIDENTS).join(", ")}.` };
    if (!str(f.note) && !f.kind) return { error: "Say what happened." };
    const t = store(caseData); if (!Array.isArray(t.incidents)) t.incidents = [];
    const x = { id: id(), date: str(f.date), kind: f.kind || "other", note: str(f.note), injury: str(f.injury), toldWho: str(f.toldWho), photos: f.photos === true || f.photos === "yes" || f.photos === "true" };
    t.incidents.push(x);
    return { incident: x };
  }
  function updateIncident(caseData, iid, f = {}) {
    const x = (store(caseData).incidents || []).find(i => i && i.id === iid);
    if (!x) return { error: "No such incident." };
    for (const k of ["note", "injury", "toldWho"]) if (f[k] !== undefined) x[k] = str(f[k]);
    if (f.photos !== undefined) x.photos = f.photos === true || f.photos === "yes" || f.photos === "true";
    return { incident: x };
  }
  function removeIncident(caseData, iid) {
    const t = store(caseData), n = (t.incidents || []).length;
    t.incidents = (t.incidents || []).filter(x => x && x.id !== iid);
    return t.incidents.length < n ? { ok: true } : { error: "No such incident." };
  }

  function dates(caseData) {
    const t = read(caseData), nursing = t.kind !== "assisted";
    const noticeDays = t.dischargeNoticeOn && t.dischargeOn ? daysBetween(t.dischargeNoticeOn, t.dischargeOn) : null;
    return {
      recordsBy: t.recordsAskedOn ? (nursing ? addBusinessDays(t.recordsAskedOn, RECORDS_BUSINESS_DAYS) : addDays(t.recordsAskedOn, HIPAA_DAYS)) : "",
      noticeDays,
      appealBy: t.dischargeNoticeOn && t.appealDays ? addDays(t.dischargeNoticeOn, t.appealDays) : "",
      stayAppealBy: t.dischargeOn ? addDays(t.dischargeOn, -1) : ""
    };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), w = [], has = k => t.incidents.some(i => i.kind === k);
    if (has("abuse") || has("neglect") || has("money")) w.push("If anyone is in danger now, call 911. Report suspected abuse, neglect or exploitation to Adult Protective Services and the state survey agency's complaint line. Staff at most facilities must report suspected crimes against residents (Elder Justice Act).");
    if (has("pressure")) w.push("For a bedsore: take dated photos, write down its stage if staff tell you, and ask in writing for the wound care plan and how often the resident is turned.");
    if (has("fall")) w.push("After a fall: ask for the incident report, whether a doctor was told, and what changed in the care plan to prevent another one.");
    if (has("medication")) w.push("For a medication error: ask which medication, the dose given and the dose ordered, and whether the doctor and pharmacist were told.");
    if (has("belongings") || has("money")) w.push("For missing belongings or money: make a police report, give the administrator a written list with values, and ask for the facility's theft and loss policy and the resident's personal funds statement.");
    if (t.incidents.some(i => !i.toldWho)) w.push("Note who at the facility was told about each incident, and tell the administrator or director of nursing in writing so there is a dated record.");
    if (!t.ombudsmanOn && (t.incidents.length || t.dischargeNoticeOn)) w.push("The long-term care ombudsman is free and confidential and advocates for residents; every state has one. Call before or while you complain.");
    if (t.dischargeNoticeOn && !t.appealedOn) {
      if (t.kind !== "assisted" && d.noticeDays != null && d.noticeDays < NOTICE_DAYS) w.push(`The notice gave ${d.noticeDays} days. Nursing homes must usually give 30 days' written notice (42 C.F.R. § 483.15(c)(4)); shorter notice is allowed only in listed situations, such as an emergency.`);
      w.push(`Appeal the discharge${d.appealBy ? ` by ${longDate(d.appealBy)}` : " within the time the notice gives"}${t.dischargeOn ? `, and before ${longDate(t.dischargeOn)} so the resident can stay while the appeal is decided` : ""}. ${t.kind === "assisted" ? "Assisted living is regulated by the state: the residency agreement and state rules set the notice and appeal steps." : "A nursing home generally cannot discharge a resident while an appeal is pending (42 C.F.R. § 483.15(c)(1)(ii))."}`);
      if (!d.appealBy) w.push("Enter the number of days to appeal printed on the notice so the deadline is tracked.");
    }
    if (d.recordsBy && d.recordsBy < today) w.push(`The records were due by ${longDate(d.recordsBy)}. Follow up in writing and mention it in a complaint if they don't arrive.`);
    if (!t.carePlanAskedOn && t.incidents.length) w.push("Ask for a care plan meeting after an incident. The resident and their representative have the right to take part in care planning.");
    return w;
  }

  const who = t => `${esc(t.resident) || "[resident]"}${t.room ? `, room ${esc(t.room)}` : ""}`;
  const sig = name => `<p>Sincerely,</p><p style="margin-top:36px;">${esc(name) || "____________________"}</p>`;
  const head = (t, today, re) => `<p>${esc(longDate(today))}</p><p>${esc(t.administrator) ? `${esc(t.administrator)}, Administrator<br>` : "Administrator<br>"}${esc(t.facility) || "[facility]"}</p><p><strong>Re: ${re}, ${who(t)}</strong></p>`;
  const incidentList = t => `<ol>${t.incidents.map(i => `<li>${esc(longDate(i.date))}: ${esc(INCIDENTS[i.kind])}${i.note ? `. ${esc(i.note)}` : ""}${i.injury ? `. Injury: ${esc(i.injury)}` : ""}${i.toldWho ? `. Told: ${esc(i.toldWho)}` : ""}${i.photos ? ". Photos taken." : ""}</li>`).join("") || "<li>[date]: [what happened]</li>"}</ol>`;
  function recordsRequestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return `${head(t, today, "Request for records")}
<p>I am ${esc(name) || "[name]"}, ${esc(t.resident) ? `the representative of ${esc(t.resident)}` : "the resident's representative"}. I am asking for copies of the resident's records, including the clinical record, care plans, assessments (MDS), medication administration records, nursing notes, physician orders, incident and accident reports, and wound care records${t.admittedOn ? ` from ${esc(longDate(t.admittedOn))} to the present` : ""}.</p>
<p>${t.kind === "assisted" ? "Please provide them within 30 days, as the law on access to health records requires." : "Under 42 C.F.R. § 483.10(g)(2), residents and their representatives may inspect records within 24 hours (excluding weekends and holidays) and receive copies within 2 working days, for a reasonable cost-based fee."}</p>${sig(name)}`;
  }
  function incidentComplaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return `${head(t, today, "Concerns about care")}
<p>I am writing about the following:</p>${incidentList(t)}
<p>Please tell me in writing what happened, what you have done, and what has changed in the care plan to prevent it from happening again. I am also asking for a care plan meeting at a time I can attend, and copies of any incident reports.</p>${sig(name)}`;
  }
  function surveyComplaintHtml(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    return `<h2 style="text-align:center;">Complaint to the state survey agency: outline</h2><p>Prepared ${esc(longDate(today))}.</p>
<p><strong>Resident:</strong> ${who(t)}${t.admittedOn ? `, admitted ${esc(longDate(t.admittedOn))}` : ""}</p>
<p><strong>Facility:</strong> ${esc(t.facility) || "[facility]"} (${esc(KINDS[t.kind] || "[type]")})${t.administrator ? `; administrator ${esc(t.administrator)}` : ""}</p>
<h3>What happened</h3>${incidentList(t)}
${t.notes ? `<p>${esc(t.notes)}</p>` : ""}
<h3>Who has been told</h3><ul>${[t.ombudsmanOn && `Long-term care ombudsman, ${esc(longDate(t.ombudsmanOn))}`, t.apsOn && `Adult Protective Services, ${esc(longDate(t.apsOn))}`, t.recordsAskedOn && `Records requested from the facility, ${esc(longDate(t.recordsAskedOn))}`].filter(Boolean).map(x => `<li>${x}</li>`).join("") || "<li>[administrator, ombudsman, APS]</li>"}</ul>
${t.dischargeNoticeOn ? `<h3>Discharge</h3><p>Notice given ${esc(longDate(t.dischargeNoticeOn))}${t.dischargeOn ? ` for ${esc(longDate(t.dischargeOn))}` : ""}. Reason given: ${esc(t.dischargeReason) || "[reason]"}.</p>` : ""}
<p><strong>Attach:</strong> photos, the incident reports, letters to the facility and their answers, the discharge notice.</p>
<p style="font-size:10pt;">Information, not legal advice.</p>`;
  }
  function dischargeAppealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(today))}</p><p>[Agency named on the discharge notice]</p><p><strong>Re: Appeal of transfer or discharge, ${who(t)}, ${esc(t.facility) || "[facility]"}</strong></p>
<p>I appeal the notice of transfer or discharge dated ${esc(longDate(t.dischargeNoticeOn)) || "[date]"}${t.dischargeOn ? `, which sets a discharge date of ${esc(longDate(t.dischargeOn))}` : ""}. The reason given was: ${esc(t.dischargeReason) || "[reason on the notice]"}.</p>
<p>I disagree because: [why the reason is wrong, or why the planned place is not safe or appropriate].</p>
<p>${t.kind === "assisted" ? "Please confirm that the resident may stay while this appeal is decided." : "Under 42 C.F.R. § 483.15(c)(1)(ii), the facility may not transfer or discharge the resident while this appeal is pending, except in the limited situations listed there."} Please send me the hearing date and a copy of the resident's records the facility relies on.</p>${sig(name)}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "nursing-home", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
    push("nh-records", "Facility records due", d.recordsBy, t.kind === "assisted" ? "30 days (health records access)" : "42 C.F.R. § 483.10(g)(2): 2 working days");
    if (t.dischargeNoticeOn && !t.appealedOn) {
      push("nh-appeal", "Appeal the discharge notice", d.appealBy, `${t.appealDays} days from the notice`);
      push("nh-stay", "Appeal before the discharge date to stay", d.stayAppealBy, "The day before the planned discharge");
    }
    return out;
  }

  return { KINDS, INCIDENTS, NOTICE_DAYS, read, set, addIncident, updateIncident, removeIncident, dates, warnings, recordsRequestHtml, incidentComplaintHtml, surveyComplaintHtml, dischargeAppealHtml, deadlineEntries };
});
