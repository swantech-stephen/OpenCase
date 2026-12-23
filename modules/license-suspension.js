// Driver's license suspension (#988): a license can be suspended for unpaid tickets or missed court dates, driving
// without insurance, too many points, a DUI arrest (an administrative suspension separate from the criminal case),
// unpaid child support or a medical review. Most states allow a short window after the notice to ask for an
// administrative hearing (often 10 days for a DUI arrest, longer for others), and many offer a restricted or hardship
// license. Keeps the notice, reason, the hearing request and outcome, the suspension's length, reinstatement steps S1..
// and fees, documents (exhibits), and drafts a hearing request, a records request and a hardship license letter.
//
//   caseData.licenseSuspension = { state, licenseNo, reasonKind, reason, noticeOn, effectiveOn, hearingDays,
//     hearingAskedOn, hearingOn, outcome, lengthDays, fee, sr22, need, steps: [{ id: S1, what, done }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.LicenseSuspension) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LicenseSuspension = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const REASONS = { unpaid: "Unpaid ticket or missed court date", insurance: "No insurance", points: "Too many points", dui: "DUI arrest or refused test", support: "Unpaid child support", medical: "Medical or vision review", other: "Other" };
  const OUTCOMES = { pending: "Not decided yet", won: "Suspension set aside", restricted: "Restricted license granted", lost: "Suspension upheld" };
  const YESNO = { no: "No", yes: "Yes" };
  const defaultDays = kind => (kind === "dui" ? 10 : 30);
  const DATES = ["noticeOn", "effectiveOn", "hearingAskedOn", "hearingOn"];
  const TEXT = ["state", "licenseNo", "reason", "need"];
  const TAG = "license-suspension";

  function read(caseData) {
    const t = caseData && caseData.licenseSuspension && typeof caseData.licenseSuspension === "object" ? caseData.licenseSuspension : {};
    const reasonKind = REASONS[t.reasonKind] ? t.reasonKind : "unpaid";
    const out = { reasonKind, outcome: OUTCOMES[t.outcome] ? t.outcome : "pending", sr22: YESNO[t.sr22] ? t.sr22 : "no",
      hearingDays: Number.isInteger(t.hearingDays) && t.hearingDays > 0 ? t.hearingDays : 0,
      lengthDays: Number.isInteger(t.lengthDays) && t.lengthDays > 0 ? t.lengthDays : 0, fee: stored(t.fee),
      steps: (Array.isArray(t.steps) ? t.steps : []).filter(x => x && x.id).map(x => ({ id: str(x.id), what: str(x.what), done: !!x.done })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.licenseSuspension = t; return t; };
  const windowDays = t => t.hearingDays || defaultDays(t.reasonKind);

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["reasonKind", REASONS], ["outcome", OUTCOMES], ["sr22", YESNO]]) if (k in f && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    for (const k of ["hearingDays", "lengthDays"]) if (k in f) { if (str(f[k]) === "") { t[k] = 0; continue; } const n = Number(f[k]); if (!Number.isInteger(n) || n < 1 || n > 36500) return { error: `${k} is a whole number of days.` }; t[k] = n; }
    for (const k of [...TEXT, ...DATES, "reasonKind", "outcome", "sr22"]) if (k in f) t[k] = str(f[k]);
    if ("fee" in f) t.fee = dollars(f.fee);
    return { record: save(caseData, t) };
  }
  function addStep(caseData, f = {}) {
    if (!str(f.what)) return { error: "Describe the step (for example: pay the reinstatement fee)." };
    const t = read(caseData), x = { id: `S${t.steps.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, what: str(f.what), done: !!f.done };
    t.steps.push(x); save(caseData, t); return { item: x };
  }
  function setStep(caseData, id, done) { const t = read(caseData), x = t.steps.find(y => y.id === id); if (!x) return { error: `No step ${id}.` }; x.done = !!done; save(caseData, t); return { item: x }; }
  function removeStep(caseData, id) { const t = read(caseData), n = t.steps.length; t.steps = t.steps.filter(x => x.id !== id); if (n === t.steps.length) return { error: `No step ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  /** Typical reinstatement steps for the reason, to start a checklist (the DMV letter has the real list) */
  function suggestedSteps(kind) {
    return ({ unpaid: ["Pay the ticket, set up a payment plan or ask the court about ability to pay", "Get the court's clearance or compliance notice", "Pay the reinstatement fee"],
      insurance: ["Buy insurance and get proof (SR-22 if required)", "Pay the reinstatement fee"],
      points: ["Take an approved driver improvement course if it lowers points", "Pay the reinstatement fee"],
      dui: ["Ask for the administrative hearing in time", "Ask about a restricted license or ignition interlock", "Finish any required alcohol education", "File SR-22 proof of insurance if required", "Pay the reinstatement fee"],
      support: ["Contact the child support agency about a payment agreement", "Get the release notice sent to the DMV"],
      medical: ["Get the medical or vision form completed by your doctor", "Schedule any required test"],
      other: ["Read the DMV notice for the steps to reinstate"] })[kind] || [];
  }

  function analysis(caseData) {
    const t = read(caseData), days = windowDays(t);
    return { hearingDays: days, hearingBy: t.noticeOn && !t.hearingAskedOn ? addDays(t.noticeOn, days) : "",
      endsOn: t.effectiveOn && t.lengthDays ? addDays(t.effectiveOn, t.lengthDays) : "", stepsLeft: t.steps.filter(x => !x.done).length };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    out.push("Don't drive while the license is suspended; driving on a suspended license is usually a separate crime and can extend the suspension.");
    if (!t.noticeOn) out.push("Find the notice date on the DMV letter; the time to ask for a hearing usually runs from it.");
    if (A.hearingBy) out.push(`Ask for the hearing by ${A.hearingBy} (${A.hearingDays} days from the notice${t.hearingDays ? "" : ", a common window; check the notice for yours"}). Ask in writing and keep proof.`);
    if (A.hearingBy && today > A.hearingBy) out.push(`The ${A.hearingBy} date has passed. Ask anyway and ask whether a late request can be accepted for good cause.`);
    if (t.reasonKind === "dui") out.push("The administrative suspension is separate from the criminal case; winning one doesn't decide the other. Ask whether a hearing request pauses the suspension and about a restricted license or ignition interlock. A criminal charge is a time to talk to a lawyer or public defender.");
    if (t.reasonKind === "unpaid") out.push("For unpaid tickets or a missed court date, the court that issued the ticket can often lift the hold: ask about a payment plan, community service or an ability-to-pay review. Some states no longer suspend for unpaid fines. See Court fines and fees.");
    if (t.reasonKind === "insurance" || t.sr22 === "yes") out.push("If an SR-22 (proof of insurance filing) is required, the insurer files it with the DMV; a lapse can restart the suspension.");
    if (t.reasonKind === "points") out.push("Check your driving record for errors and whether a driver improvement course removes points.");
    if (t.reasonKind === "support") out.push("The child support agency can usually release the hold after a payment agreement. If your income changed, see Child support change.");
    if (!t.need) out.push("If you need to drive for work, school, medical care or childcare, write that down; many states offer a restricted or hardship license.");
    if (t.outcome === "lost") out.push("If the suspension was upheld, check how long you have to ask a court to review the decision; that window is often short.");
    if (A.stepsLeft) out.push(`${A.stepsLeft} reinstatement step${A.stepsLeft === 1 ? "" : "s"} left.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (t, name) => p(`${esc(name) || "[your name]"}<br>Driver's license number: ${esc(t.licenseNo) || "[number]"}<br>[date of birth]<br>[address, phone, email]`);
  const to = t => `To: ${esc(t.state) ? `${esc(t.state)} ` : ""}Department of Motor Vehicles${t.reasonKind === "dui" ? ", administrative hearings" : ""}`;
  function hearingHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(to(t))
      + p(`Re: Request for an administrative hearing${t.noticeOn ? `, notice dated ${longDate(t.noticeOn)}` : ""}`)
      + p(`I request a hearing on the ${t.reasonKind === "dui" ? "administrative suspension of my driving privilege" : "suspension of my driver's license"}${t.effectiveOn ? ` set to take effect ${longDate(t.effectiveOn)}` : ""}. The reason stated was: ${t.reason ? `“${esc(t.reason)}”` : esc(REASONS[t.reasonKind].toLowerCase())}.`)
      + p("Please also:") + `<ol><li>Tell me whether this request pauses (stays) the suspension until the hearing, and if not, how to ask for a stay.</li><li>Send me copies of the records you will rely on${t.reasonKind === "dui" ? ", including the officer's report and any test results" : ""}.</li><li>Tell me whether I may attend by phone or video.</li></ol>`
      + sign(t, name);
  }
  function recordsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(to(t)) + p("Re: Request for my driving record and suspension file")
      + p("Please send me a copy of:") + `<ol><li>My complete driving record.</li><li>Every notice of suspension sent to me, with the date and address it was mailed to.</li><li>The documents the suspension was based on${t.reasonKind === "unpaid" ? ", including the court's notice of failure to pay or appear" : t.reasonKind === "support" ? ", including the child support agency's notice" : t.reasonKind === "dui" ? ", including the officer's sworn report" : ""}.</li><li>A list of what I must do to reinstate, and the fees.</li></ol>`
      + sign(t, name);
  }
  function hardshipHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(to(t)) + p("Re: Application for a restricted or hardship license")
      + p(`My license is suspended${t.effectiveOn ? ` from ${longDate(t.effectiveOn)}` : ""} for ${esc(REASONS[t.reasonKind].toLowerCase())}. I ask for a restricted license so I can drive for necessary purposes.`)
      + p(`Why I need to drive: ${esc(t.need) || "[work, school, medical care, childcare: where, when and why other transportation doesn't work]"}`)
      + p("I will follow any conditions you set (hours, routes, ignition interlock or proof of insurance). Supporting documents are attached.") + sign(t, name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.hearingBy) out.push({ id: "dls-hearing", type: "deadline", kind: "license-suspension", title: `Ask for the license suspension hearing${t.hearingDays ? "" : " (check the notice)"}`, due: A.hearingBy, rule: `${A.hearingDays} days after the notice`, steps: ["Send the hearing request in writing and keep proof."], servedOn: t.noticeOn, method: "", count: 1, done: false });
    if (t.hearingOn && t.outcome === "pending") out.push({ id: "dls-hearing-date", type: "deadline", kind: "license-suspension", title: "License suspension hearing", due: t.hearingOn, rule: "Set by the DMV", steps: ["Bring the notice, your records and witnesses."], servedOn: t.hearingAskedOn, method: "", count: 1, done: false });
    if (A.endsOn) out.push({ id: "dls-ends", type: "deadline", kind: "license-suspension", title: "Suspension period ends: reinstate (it isn't automatic)", due: A.endsOn, rule: `${t.lengthDays} days after it took effect`, steps: ["Finish the reinstatement steps and pay the fee."], servedOn: t.effectiveOn, method: "", count: 1, done: false });
    return out;
  }

  return { REASONS, OUTCOMES, YESNO, TAG, read, set, addStep, setStep, removeStep, attachDocs, suggestedSteps, analysis, warnings, hearingHtml, recordsHtml, hardshipHtml, deadlineEntries, money };
});
