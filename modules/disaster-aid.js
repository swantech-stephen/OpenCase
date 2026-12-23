// Disaster assistance (#958). After a declared disaster, FEMA Individual Assistance decision letters often say
// "ineligible" for reasons that can be fixed: insurance not settled yet, ownership or occupancy not proven, identity
// not verified, or not enough damage found at inspection. An appeal is due within 60 days of the letter's date.
// This keeps the registration, each decision letter with its reason in plain words and what fixes it, the documents
// filed as exhibits, the 60-day appeal dates, and drafts the appeal letter and a request for a copy of the file.
//
//   caseData.disasterAid = { disasterNo, registrationId, name, address, appliedOn, inspectedOn, insurer,
//     insuranceDecisionOn, insuranceSentOn, fileRequestedOn, notes,
//     decisions: [{ id, letterOn, program, result, amount (cents), reason, details, appealedOn, docs: [uid] }] }
//
// Pure logic with no DOM code, shared by the browser (window.DisasterAid) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DisasterAid = factory();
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

  const APPEAL_DAYS = 60;
  const PROGRAMS = { housing: "Housing assistance (rent, repair, replacement)", "other-needs": "Other needs (personal property, transportation, medical, funeral)", "rental": "Rental assistance", "hazard-mitigation": "Hazard mitigation", other: "Other" };
  const RESULTS = { eligible: "Eligible", partial: "Eligible, amount too low", ineligible: "Ineligible", pending: "Pending / more information needed" };
  // Common reasons, in plain words, with what usually answers them
  const REASONS = {
    insurance: { label: "Insurance: not settled or not sent", plain: "FEMA can't pay for what insurance covers, so it waits for the insurance decision.", fix: ["The insurance settlement or denial letter", "The adjuster's estimate", "A note of anything insurance didn't cover or paid too little for"] },
    ownership: { label: "Ownership not proven", plain: "FEMA couldn't confirm you own the home.", fix: ["Deed, title or mortgage statement", "Property tax bill or homeowner's insurance policy", "For inherited or family land: a will, probate papers, or a signed statement of ownership where FEMA accepts one"] },
    occupancy: { label: "Occupancy not proven", plain: "FEMA couldn't confirm you lived there as your main home at the time of the disaster.", fix: ["A utility bill, lease or rent receipts in your name at the address", "A driver's license or ID with the address", "A letter from an employer, school, landlord or official showing you lived there"] },
    identity: { label: "Identity not verified", plain: "FEMA couldn't match your identity to the registration.", fix: ["A government photo ID", "Your Social Security card or a document showing the number", "Proof of the name used on the registration if it changed"] },
    damage: { label: "Not enough damage found (\"insufficient damage\")", plain: "The inspector found the home safe to live in, or found less damage than you did.", fix: ["Dated photos and video of the damage", "Contractor or repair estimates", "A request for a new inspection, with what the inspector missed"] },
    duplicate: { label: "Someone else in the household applied", plain: "FEMA found another registration from the same address.", fix: ["Proof you live separately (a separate lease, utility bill or mailing address)", "A statement of who lives in the home"] },
    "no-contact": { label: "Couldn't reach you / missed inspection", plain: "FEMA couldn't reach you to schedule the inspection.", fix: ["Your current phone and mailing address", "A request to schedule the inspection"] },
    other: { label: "Other reason", plain: "", fix: ["Whatever the letter asks for"] }
  };
  const DATES = ["appliedOn", "inspectedOn", "insuranceDecisionOn", "insuranceSentOn", "fileRequestedOn"];

  function readDecision(x) {
    return { id: str(x.id), letterOn: date(x.letterOn), program: PROGRAMS[x.program] ? x.program : "housing", result: RESULTS[x.result] ? x.result : "ineligible",
      amount: stored(x.amount), reason: REASONS[x.reason] ? x.reason : "other", details: str(x.details), appealedOn: date(x.appealedOn), docs: uids(x.docs) };
  }
  function read(caseData) {
    const t = caseData && caseData.disasterAid && typeof caseData.disasterAid === "object" ? caseData.disasterAid : {};
    const out = { disasterNo: str(t.disasterNo), registrationId: str(t.registrationId), name: str(t.name), address: str(t.address), insurer: str(t.insurer), notes: str(t.notes) };
    DATES.forEach(k => { out[k] = date(t[k]); });
    out.decisions = (Array.isArray(t.decisions) ? t.decisions : []).filter(x => x && str(x.id)).map(readDecision);
    return out;
  }
  const save = (caseData, t) => { caseData.disasterAid = t; return t; };
  const nextId = t => `D${t.decisions.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["disasterNo", "registrationId", "name", "address", "insurer", "notes", ...DATES]) if (k in f) t[k] = str(f[k]);
    return { record: save(caseData, t) };
  }
  function check(f) {
    for (const k of ["letterOn", "appealedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("program" in f && str(f.program) && !PROGRAMS[f.program]) return `program is one of ${Object.keys(PROGRAMS).join(", ")}.`;
    if ("result" in f && str(f.result) && !RESULTS[f.result]) return `result is one of ${Object.keys(RESULTS).join(", ")}.`;
    if ("reason" in f && str(f.reason) && !REASONS[f.reason]) return `reason is one of ${Object.keys(REASONS).join(", ")}.`;
    return "";
  }
  function addDecision(caseData, f = {}) {
    if (!ISO.test(str(f.letterOn))) return { error: "Add the date on the decision letter (YYYY-MM-DD); the 60 days to appeal count from it." };
    const err = check(f); if (err) return { error: err };
    const t = read(caseData), x = readDecision({ ...f, id: nextId(t), amount: dollars(f.amount), docs: [] });
    t.decisions.push(x); save(caseData, t);
    return { decision: x };
  }
  function updateDecision(caseData, id, f = {}) {
    const t = read(caseData), i = t.decisions.findIndex(x => x.id === id);
    if (i < 0) return { error: `No decision ${id}.` };
    if ("letterOn" in f && !ISO.test(str(f.letterOn))) return { error: "letterOn should be YYYY-MM-DD." };
    const err = check(f); if (err) return { error: err };
    const x = { ...t.decisions[i] };
    for (const k of ["letterOn", "program", "result", "reason", "details", "appealedOn"]) if (k in f) x[k] = str(f[k]);
    if ("amount" in f) x.amount = dollars(f.amount);
    t.decisions[i] = readDecision(x); save(caseData, t);
    return { decision: t.decisions[i] };
  }
  function removeDecision(caseData, id) {
    const t = read(caseData), n = t.decisions.length;
    t.decisions = t.decisions.filter(x => x.id !== id);
    if (t.decisions.length === n) return { error: `No decision ${id}.` };
    save(caseData, t); return { removed: id };
  }
  /** Links supporting documents (exhibit uids) to a decision */
  function attachDocs(caseData, id, list = []) {
    const t = read(caseData), x = t.decisions.find(d => d.id === id);
    if (!x) return { error: `No decision ${id}.` };
    x.docs = uids([...x.docs, ...list]); save(caseData, t);
    return { decision: x };
  }
  const tagOf = x => `fema-${x.id}`;
  const appealable = x => x.result === "ineligible" || x.result === "partial";
  const appealDue = x => (x.letterOn ? addDays(x.letterOn, APPEAL_DAYS) : "");

  /** Where each decision stands: "appealed", "open" (days left), "late", or "none" (nothing to appeal) */
  function status(x, today = todayIso()) {
    if (!appealable(x)) return { kind: "none", due: "" };
    if (x.appealedOn) return { kind: "appealed", due: appealDue(x) };
    const due = appealDue(x), left = daysBetween(today, due);
    return left < 0 ? { kind: "late", due, left } : { kind: "open", due, left };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (!t.registrationId) out.push("Add the FEMA registration number and the disaster number: put both on every page you send.");
    for (const x of t.decisions) {
      const s = status(x, today), R = REASONS[x.reason];
      if (s.kind === "open") out.push(`${x.id} (${R.label}): appeal by ${s.due}, ${s.left} day${s.left === 1 ? "" : "s"} left. FEMA counts 60 days from the date on the letter.`);
      if (s.kind === "late") out.push(`${x.id}: the 60 days to appeal ended ${s.due}. Late appeals are sometimes accepted with a good reason; say why in the letter.`);
      if (appealable(x) && !x.appealedOn && !x.docs.length) out.push(`${x.id}: add the documents that answer "${R.label}" (${R.fix.slice(0, 2).join("; ")}).`);
      if (x.reason === "other" && !x.details && appealable(x)) out.push(`${x.id}: copy the reason from the letter into Details.`);
    }
    const ins = t.decisions.filter(x => x.reason === "insurance" && appealable(x));
    if (ins.length && t.insuranceDecisionOn && !t.insuranceSentOn) out.push(`The insurance decision came ${t.insuranceDecisionOn}: send it to FEMA (upload it or mail it) so it can review what insurance didn't cover.`);
    if (ins.length && !t.insuranceDecisionOn) out.push("FEMA is waiting on the insurance decision. Ask the insurer for a written settlement or denial; FEMA generally asks for it within 12 months of registering.");
    if (t.decisions.some(x => x.reason === "damage" && appealable(x)) && !t.decisions.some(x => x.docs.length)) out.push("For \"insufficient damage\": dated photos and a contractor's estimate are the usual proof; you can ask for a new inspection.");
    if (!t.fileRequestedOn && t.decisions.some(appealable)) out.push("Ask FEMA for a copy of your file (inspection report and notes) to see exactly what it relied on.");
    out.push("Other help may be available from the SBA disaster loan program (homeowners and renters, not only businesses), Disaster Unemployment Assistance, and local recovery groups.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ids = t => [t.registrationId ? `FEMA registration number ${esc(t.registrationId)}` : "FEMA registration number [number]", t.disasterNo ? `Disaster number ${esc(t.disasterNo)}` : "Disaster number [number]"].join("<br>");
  const sign = (t, name) => p(`Signed: ____________________ Date: __________<br>${esc(name || t.name) || "[your name]"}<br>${esc(t.address) || "[damaged home address]"}<br>[current mailing address, phone]`);
  /** The appeal letter for one decision, answering its reason with the documents linked to it */
  function appealHtml(caseData, id, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), x = t.decisions.find(d => d.id === id);
    if (!x) return "";
    const R = REASONS[x.reason];
    return p(longDate(today)) + p("FEMA - Individuals &amp; Households Program<br>National Processing Service Center")
      + p(`${esc(name || t.name) || "[your name]"}<br>${ids(t)}<br>Damaged home: ${esc(t.address) || "[address]"}`)
      + p(`Re: Appeal of the decision dated ${longDate(x.letterOn) || "[date]"} (${esc(PROGRAMS[x.program])})`)
      + p(`I appeal FEMA's decision${x.result === "partial" ? ` on the amount${x.amount ? ` (${money(x.amount)})` : ""}` : " that I am ineligible"}. The letter gives this reason: ${esc(x.details) || esc(R.label)}.`)
      + p(x.reason === "insurance" ? `My insurance${t.insurer ? ` (${esc(t.insurer)})` : ""} ${t.insuranceDecisionOn ? `decided my claim on ${longDate(t.insuranceDecisionOn)}` : "has [settled / denied] my claim"}. The settlement does not cover all of my disaster-caused needs; the insurance decision is enclosed.`
        : x.reason === "damage" ? "The damage to my home is greater than the inspection found. The enclosed photos and estimates show it. I ask for a new inspection."
        : x.reason === "ownership" ? "I owned the home at the time of the disaster. The enclosed documents show it."
        : x.reason === "occupancy" ? "The home was my primary residence at the time of the disaster. The enclosed documents show it."
        : x.reason === "identity" ? "The enclosed documents verify my identity."
        : x.reason === "duplicate" ? "My household is separate from the other registration at this address. The enclosed documents show it."
        : x.reason === "no-contact" ? "I was not reachable to schedule the inspection. My current contact information is below; please schedule an inspection."
        : "[Explain why the decision is wrong]")
      + p("Enclosed:") + `<ul>${x.docs.length ? x.docs.map(u => `<li>${esc(label(u))}</li>`).join("") : R.fix.map(f => `<li>[${esc(f)}]</li>`).join("")}<li>A copy of the decision letter</li></ul>`
      + p("I ask FEMA to review this appeal and change its decision.") + sign(t, name);
  }
  /** Request for a copy of the FEMA file (inspection report, notes) */
  function fileRequestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p("FEMA - Records Management / Disclosure Office")
      + p(`Re: Request for a copy of my disaster assistance file<br>${ids(t)}`)
      + p("Under the Privacy Act and the Freedom of Information Act, I ask for a copy of my FEMA disaster assistance file, including the inspection report, photos, inspector notes, case notes and every decision letter.")
      + p("I am the applicant and agree to pay reasonable fees, but ask that they be waived. Please send the records to the address below.") + sign(t, name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    for (const x of t.decisions) {
      const s = status(x, today);
      if (s.kind === "open") out.push({ id: `fema-appeal-${x.id}`, type: "deadline", kind: "disaster-aid", title: `Appeal the FEMA decision (${REASONS[x.reason].label})`, due: s.due, rule: "60 days from the date on the FEMA decision letter", steps: ["Gather the documents that answer the reason, then draft the appeal from Disaster assistance."], servedOn: x.letterOn, method: "", count: 1, done: false });
    }
    if (t.appliedOn && !t.insuranceSentOn && t.decisions.some(x => x.reason === "insurance" && appealable(x))) out.push({ id: "fema-insurance", type: "deadline", kind: "disaster-aid", title: "Send the insurance decision to FEMA", due: addDays(t.appliedOn, 365), rule: "FEMA generally asks for insurance information within 12 months of registering", steps: ["Send the settlement or denial letter as soon as it arrives."], servedOn: t.appliedOn, method: "", count: 1, done: false });
    return out;
  }

  return { APPEAL_DAYS, PROGRAMS, RESULTS, REASONS, read, set, addDecision, updateDecision, removeDecision, attachDocs, tagOf, status, appealDue, warnings, appealHtml, fileRequestHtml, deadlineEntries, money };
});
