// Traffic ticket (#854). A driver with a ticket and a court date: the citation, the choices (pay, plead not guilty,
// traffic school or deferral, more time), how the officer measured the speed, evidence of the scene, a missed court
// date, and the license. Drafts a not-guilty plea with a request for trial, a request for the officer's records, a
// motion to reset a missed court date, and a trial outline. Paying over time and getting a suspended license back
// live in Court fines and fees (court-debt.js). Kept as:
//
//   caseData.trafficTicket = { number, issuedOn, offense, statute, court, county, fine (cents), points, officer, agency,
//     method: radar|lidar|pace|aircraft|camera|visual|other, speed, limit, cdl, courtDate, answerBy, choice,
//     pleaFiledOn, recordsAskedOn, trialOn, missedOn, missedReason, licenseStatus: valid|suspended|pending,
//     licenseReason: fta|fines|points|insurance|other, notes,
//     evidence: [{ id, kind: photo|diagram|video|witness|document|other, note }] }
//
// Pure logic with no DOM code, shared by the browser (window.TrafficTicket) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TrafficTicket = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const cents = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const int = v => { const n = parseInt(String(v == null ? "" : v).replace(/[^\d]/g, ""), 10); return Number.isFinite(n) ? n : 0; };
  const id = () => Math.random().toString(36).slice(2, 10);

  const METHODS = {
    radar: { label: "Radar", records: ["The radar unit's make, model and serial number", "Calibration and certification records for the unit, and the tuning-fork test results from the start and end of the officer's shift", "The officer's radar training and certification"],
      questions: ["When was the radar unit last calibrated, and do you have the certificate?", "Did you test it with tuning forks before and after your shift? What were the results?", "How far away was my car when you got the reading, and were other vehicles nearby?", "Was the unit stationary or moving?"] },
    lidar: { label: "Laser (lidar)", records: ["The lidar unit's make, model and serial number", "Calibration and certification records, and the start-of-shift accuracy checks", "The officer's lidar training and certification"],
      questions: ["When was the laser unit last calibrated and checked for accuracy?", "From what distance and angle did you aim, and at what part of my car?", "Were you holding it steady or resting it on something?"] },
    pace: { label: "Pacing (followed the car)", records: ["The patrol car's speedometer calibration records"],
      questions: ["How far did you follow my car, and at a steady distance?", "When was your speedometer last calibrated?", "Did you speed up to catch up before pacing?"] },
    aircraft: { label: "Aircraft timing", records: ["The flight log and timing records", "The marked distance between the road markers and its survey"],
      questions: ["Who timed the car from the air, and will that officer testify?", "How was the measured distance marked and checked?", "How did the ground officer know which car the pilot meant?"] },
    camera: { label: "Camera (red light or speed camera)", records: ["The photos and video", "The camera's calibration and maintenance records", "The yellow-light timing for that signal (red light camera)"],
      questions: ["Does the photo show the driver's face, or only the plate?", "How long was the yellow light?", "When was the camera last checked?"] },
    visual: { label: "Officer's estimate", records: [],
      questions: ["Where were you, and how far away was my car?", "What made you think the car was going that speed?", "Was anything blocking your view?"] },
    other: { label: "Something else / not a speeding ticket", records: [], questions: ["What exactly did you see, and from where?", "Was anything blocking your view?"] }
  };
  const CHOICES = {
    pay: { label: "Pay the fine", detail: "Usually counts as a guilty plea: the points go on your license and your insurance may go up. Quickest; the case ends." },
    notGuilty: { label: "Plead not guilty and ask for a trial", detail: "The state has to prove the ticket, usually with the officer there to testify. You can ask for the officer's records first." },
    school: { label: "Traffic school or a deferral", detail: "Where the court offers it, finishing a class or a period without new tickets can keep the points off or dismiss the ticket. Often only once every few years." },
    noContest: { label: "No contest (nolo contendere)", detail: "Where allowed, you accept the penalty without admitting fault; points may still apply. Rules differ by state." },
    time: { label: "Ask for more time to pay", detail: "If you can't pay all at once, ask for a payment plan or community service. Use Court fines and fees." }
  };
  const LICENSE = { valid: "Valid", pending: "Suspension pending", suspended: "Suspended" };
  const REASONS = { fta: "Missed a court date", fines: "Unpaid fines", points: "Too many points", insurance: "No insurance", other: "Other" };
  const EVIDENCE = { photo: "Photo", diagram: "Diagram of the scene", video: "Video (dashcam or phone)", witness: "Witness", document: "Document (receipt, repair record)", other: "Other" };
  const TEXT = ["number", "offense", "statute", "court", "county", "officer", "agency", "missedReason", "notes"];
  const DATES = ["issuedOn", "courtDate", "answerBy", "pleaFiledOn", "recordsAskedOn", "trialOn", "missedOn"];

  function read(caseData) {
    const t = caseData && caseData.trafficTicket && typeof caseData.trafficTicket === "object" ? caseData.trafficTicket : {};
    const out = { method: METHODS[t.method] ? t.method : "", choice: CHOICES[t.choice] ? t.choice : "", licenseStatus: LICENSE[t.licenseStatus] ? t.licenseStatus : "",
      licenseReason: REASONS[t.licenseReason] ? t.licenseReason : "", cdl: t.cdl === true, fine: typeof t.fine === "number" ? Math.max(0, Math.round(t.fine)) : cents(t.fine), points: int(t.points), speed: int(t.speed), limit: int(t.limit),
      evidence: (Array.isArray(t.evidence) ? t.evidence : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), kind: EVIDENCE[x.kind] ? x.kind : "other", note: str(x.note) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }

  /** fine is given in dollars and kept in cents. Returns { ticket } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("method" in f && str(f.method) && !METHODS[f.method]) return { error: `Method is one of: ${Object.keys(METHODS).join(", ")}.` };
    if ("choice" in f && str(f.choice) && !CHOICES[f.choice]) return { error: `Choice is one of: ${Object.keys(CHOICES).join(", ")}.` };
    if ("licenseStatus" in f && str(f.licenseStatus) && !LICENSE[f.licenseStatus]) return { error: `License status is one of: ${Object.keys(LICENSE).join(", ")}.` };
    if ("licenseReason" in f && str(f.licenseReason) && !REASONS[f.licenseReason]) return { error: `License reason is one of: ${Object.keys(REASONS).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 2000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    ["method", "choice", "licenseStatus", "licenseReason"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("fine" in f) t.fine = cents(f.fine);
    ["points", "speed", "limit"].forEach(k => { if (k in f) t[k] = int(f[k]); });
    if ("cdl" in f) t.cdl = f.cdl === true || f.cdl === "true" || f.cdl === "on";
    caseData.trafficTicket = t;
    return { ticket: t };
  }

  function addEvidence(caseData, f = {}) {
    if (!str(f.note)) return { error: "Describe the evidence." };
    const t = read(caseData), e = { id: id(), kind: EVIDENCE[f.kind] ? f.kind : "other", note: str(f.note).slice(0, 1000) };
    t.evidence.push(e);
    caseData.trafficTicket = t;
    return { evidence: e };
  }
  function removeEvidence(caseData, eid) {
    const t = read(caseData), n = t.evidence.length;
    t.evidence = t.evidence.filter(e => e.id !== eid);
    caseData.trafficTicket = t;
    return n !== t.evidence.length;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (!t.courtDate && !t.answerBy) out.push("Find the court date or the date to answer on the ticket and enter it. Missing it can lead to a suspended license or a warrant.");
    const answerDate = t.answerBy || t.courtDate;
    if (answerDate && answerDate < today && !t.pleaFiledOn && !t.missedOn) out.push(`The date on the ticket (${answerDate}) has passed with no plea recorded. If you missed it, enter the missed date and draft a motion to reset it; call the clerk right away.`);
    if (t.missedOn) out.push("A missed court date can lead to a failure-to-appear suspension or a warrant. Ask the court to reset the date as soon as you can, and explain why you missed it.");
    if (t.cdl) out.push("With a commercial driver's license, the court can't hide a conviction through a deferral or diversion (49 C.F.R. § 384.226), and a conviction counts even if you were driving your own car.");
    if (t.choice === "pay") out.push("Paying usually counts as a guilty plea. Check how many points it adds and whether traffic school or a deferral is offered first.");
    if (t.choice === "notGuilty" && !t.recordsAskedOn && t.method && METHODS[t.method].records.length) out.push("Ask the prosecutor for the officer's notes and the device records before trial; see Ask for the officer's records.");
    if (t.method === "camera") out.push("Camera tickets are often handled differently: some are civil and go to the car's owner, with their own process to contest. Read the notice for how to dispute it.");
    if (t.speed && t.limit && t.speed > t.limit) { const over = t.speed - t.limit; if (over >= 25) out.push(`${over} mph over the limit can be a more serious offense in many states (reckless or super speeder rules). Read the statute on the ticket.`); }
    if (t.licenseStatus === "suspended" || t.licenseStatus === "pending") out.push(t.licenseReason === "fta" ? "A failure-to-appear suspension usually lifts once the case is back on the calendar and resolved. Ask the clerk what proof the license office needs." : "To get the license back, use Court fines and fees for unpaid fines and the reinstatement request.");
    if (t.licenseStatus === "suspended") out.push("Don't drive on a suspended license: it is a separate offense. Ask whether your state offers a limited or hardship permit.");
    out.push("Rules differ by state and court. This is information, not legal advice.");
    return out;
  }

  /** The choices laid out side by side, with the one picked marked. */
  function options(caseData) {
    const t = read(caseData);
    return Object.entries(CHOICES).map(([k, c]) => ({ id: k, label: c.label, detail: c.detail, picked: t.choice === k }));
  }

  const caption = (t, title, name) => `<p style="text-align: center; margin: 0;">${esc(t.court ? t.court.toUpperCase() : "[COURT]")}${t.county ? `<br>${esc(t.county.toUpperCase())}` : ""}</p>
<p style="margin: 12pt 0;">STATE v. ${esc(name || "[Your name]")}<br>Citation No. ${esc(t.number || "[number]")}</p>
<p style="text-align: center; font-weight: bold; margin: 12pt 0;">${esc(title)}</p>`;
  const p = s => `<p style="text-indent: 0.5in; margin: 0 0 12pt 0;">${s}</p>`;
  const sign = name => `<p style="margin: 24pt 0 0 0;">______________________________<br>${esc(name || "[Your name]")}<br>[Address]<br>[Phone]<br>Date: ____________</p>`;
  const charge = t => `${t.offense ? esc(t.offense) : "the offense charged"}${t.statute ? ` (${esc(t.statute)})` : ""}${t.issuedOn ? `, cited on ${esc(longDate(t.issuedOn))}` : ""}`;

  function notGuiltyPleaHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return caption(t, "PLEA OF NOT GUILTY AND REQUEST FOR TRIAL", name) +
      p(`The defendant, ${esc(name || "[Your name]")}, pleads not guilty to ${charge(t)}, and asks the Court to set the case for trial.`) +
      p("The defendant asks that the citing officer be present at trial, and asks for any discovery the defendant is entitled to under the rules of this Court, including the officer's notes, any video, and the records of any device used to measure speed.") +
      p("Please send notice of the trial date to the address below.") + sign(name);
  }

  function recordsRequestHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), m = METHODS[t.method] || METHODS.other;
    const items = ["A copy of the citation, front and back, and the officer's notes", "Any dashcam or body camera video of the stop", "The dispatch and radio logs for the stop", ...m.records];
    return caption(t, "REQUEST FOR DISCOVERY", name) +
      p(`The defendant asks the State to produce the following for ${charge(t)}${t.officer ? `, issued by ${esc(t.officer)}` : ""}${t.agency ? ` of ${esc(t.agency)}` : ""}:`) +
      `<ol style="margin: 0 0 12pt 0.5in;">${items.map(i => `<li>${esc(i)}</li>`).join("")}</ol>` +
      p("Please produce these before the trial date so the defendant can prepare.") + sign(name);
  }

  function resetMotionHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return caption(t, "MOTION TO RESET COURT DATE", name) +
      p(`The defendant was cited for ${charge(t)}. The case was set for ${esc(longDate(t.courtDate || t.answerBy) || "[date]")}${t.missedOn && t.missedOn !== (t.courtDate || t.answerBy) ? ` and the defendant missed the date of ${esc(longDate(t.missedOn))}` : " and the defendant was not able to appear"}.`) +
      p(`The reason: ${esc(t.missedReason || "[Why you missed it: illness, a notice sent to an old address, work, a family emergency. Attach proof.]")}`) +
      p("The defendant did not mean to miss court and wants to resolve the case. The defendant asks the Court to set aside any failure-to-appear finding, recall any warrant or license suspension notice that came from the missed date, and set a new court date.") + sign(name);
  }

  function trialOutlineHtml(caseData) {
    const t = read(caseData), m = METHODS[t.method] || METHODS.other;
    const li = a => `<ul style="margin: 0 0 12pt 0;">${a.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
    return `<p style="font-weight: bold; margin: 0 0 12pt 0;">Trial outline: ${esc(t.offense || "traffic ticket")}${t.number ? ` (No. ${esc(t.number)})` : ""}</p>` +
      `<p style="margin: 0;"><strong>What the State has to prove</strong></p>${li([`Read the statute${t.statute ? ` (${t.statute})` : ""} and list each thing it requires.`, "That you were the driver, on that road, on that date.", t.speed && t.limit ? `That the car was going ${t.speed} in a ${t.limit} zone, measured by ${m.label.toLowerCase()}.` : "That what the officer saw actually happened."])}` +
      `<p style="margin: 0;"><strong>Questions for the officer</strong></p>${li(m.questions)}` +
      `<p style="margin: 0;"><strong>Your evidence</strong></p>${li(t.evidence.length ? t.evidence.map(e => `${EVIDENCE[e.kind]}: ${e.note}`) : ["[Photos of the scene and signs, a diagram, video, witnesses]"])}` +
      `<p style="margin: 0;"><strong>Before trial</strong></p>${li(["Bring three copies of each photo or document.", "If the officer doesn't appear, ask the judge to dismiss.", "Be polite and brief; speak to the judge, not the officer."])}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    const push = (eid, title, due, rule, steps = []) => { if (due && due >= today) out.push({ id: eid, type: "court", kind: "traffic", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    if (!t.pleaFiledOn) push("trf-answer", "Answer the traffic ticket", t.answerBy, "The date to answer on the ticket", ["Decide: pay, plead not guilty, traffic school, or ask for time."]);
    push("trf-court", "Traffic court date", t.courtDate, "The court date on the ticket", ["Bring the ticket, your license and any evidence.", "Arrive early."]);
    push("trf-trial", "Traffic trial", t.trialOn, "Set by the court", ["Bring three copies of each exhibit and your outline."]);
    return out;
  }

  return { METHODS, CHOICES, LICENSE, REASONS, EVIDENCE, read, set, addEvidence, removeEvidence, warnings, options, notGuiltyPleaHtml, recordsRequestHtml, resetMotionHtml, trialOutlineHtml, deadlineEntries, money };
});
