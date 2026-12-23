// Police report (#971). A police report often matters later in insurance, court and protective order cases. Agencies
// usually let a person get a copy, add a supplemental statement, or ask for a factual correction. Keeps the report,
// each thing that's wrong or missing with what it should say and the proof (exhibits), each request to the agency
// and its answer, and drafts a copy request, a supplemental statement and a correction request. Recordings (body
// camera, 911) go through Public records requests.
//
//   caseData.policeReport = { agency, reportNo, incidentOn, reportedOn, officer, badge, kind, state, myRole,
//     gotCopyOn, errors: [{ id: E1, kind, says, should, proof: [uid] }], requests: [{ id: R1, what, sentOn, fee
//     (cents), answer, answeredOn }], notes }
//
// Pure logic with no DOM code, shared by the browser (window.PoliceReport) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PoliceReport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const KINDS = { crash: "Car crash", theft: "Theft or burglary", assault: "Assault or threat", domestic: "Domestic incident", property: "Property damage", fraud: "Fraud or identity theft", other: "Other" };
  const ROLES = { victim: "Victim or reporting person", driver: "Driver or party", witness: "Witness", accused: "Named as a suspect" };
  const ERRORS = { name: "Name or contact information", date: "Date, time or place", statement: "My statement is wrong or missing", fact: "A fact is wrong", damage: "Damage or injuries", witness: "A witness is missing", vehicle: "Vehicle or insurance details", other: "Other" };
  const REQUESTS = { copy: "Copy of the report", supplement: "Add a supplemental statement", correction: "Correct the report", other: "Other" };
  const FOLLOW_UP_DAYS = 14;
  const TAG = "police-report";

  function read(caseData) {
    const t = caseData && caseData.policeReport && typeof caseData.policeReport === "object" ? caseData.policeReport : {};
    return {
      agency: str(t.agency), reportNo: str(t.reportNo), incidentOn: date(t.incidentOn), reportedOn: date(t.reportedOn), officer: str(t.officer), badge: str(t.badge),
      kind: KINDS[t.kind] ? t.kind : "other", myRole: ROLES[t.myRole] ? t.myRole : "victim", state: str(t.state).toUpperCase().slice(0, 2), gotCopyOn: date(t.gotCopyOn), notes: str(t.notes),
      errors: (Array.isArray(t.errors) ? t.errors : []).filter(x => x && x.id).map(x => ({ id: str(x.id), kind: ERRORS[x.kind] ? x.kind : "other", says: str(x.says), should: str(x.should), proof: uids(x.proof) })),
      requests: (Array.isArray(t.requests) ? t.requests : []).filter(x => x && x.id).map(x => ({ id: str(x.id), what: REQUESTS[x.what] ? x.what : "other", sentOn: date(x.sentOn), fee: Number.isFinite(x.fee) ? Math.max(0, Math.round(x.fee)) : 0, answer: str(x.answer), answeredOn: date(x.answeredOn) }))
    };
  }
  const save = (caseData, t) => { caseData.policeReport = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["incidentOn", "reportedOn", "gotCopyOn"]) if (k in f) { if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` }; t[k] = str(f[k]); }
    if ("kind" in f && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    if ("myRole" in f && !ROLES[f.myRole]) return { error: `myRole is one of ${Object.keys(ROLES).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const k of ["agency", "reportNo", "officer", "badge", "kind", "myRole", "notes"]) if (k in f) t[k] = str(f[k]);
    return { record: save(caseData, t) };
  }
  function addError(caseData, f = {}) {
    if (f.kind && !ERRORS[f.kind]) return { error: `kind is one of ${Object.keys(ERRORS).join(", ")}.` };
    if (!str(f.should)) return { error: "What it should say is required." };
    const t = read(caseData), x = { id: nextId(t.errors, "E"), kind: f.kind || "fact", says: str(f.says), should: str(f.should), proof: uids(f.proof) };
    t.errors.push(x); save(caseData, t); return { error_item: x };
  }
  function removeError(caseData, id) { const t = read(caseData), n = t.errors.length; t.errors = t.errors.filter(x => x.id !== id); if (n === t.errors.length) return { error: `No item ${id}.` }; save(caseData, t); return { removed: id }; }
  function addRequest(caseData, f = {}) {
    if (f.what && !REQUESTS[f.what]) return { error: `what is one of ${Object.keys(REQUESTS).join(", ")}.` };
    if (str(f.sentOn) && !ISO.test(str(f.sentOn))) return { error: "sentOn should be YYYY-MM-DD." };
    const t = read(caseData), r = { id: nextId(t.requests, "R"), what: f.what || "copy", sentOn: date(f.sentOn) || todayIso(), fee: dollars(f.fee), answer: "", answeredOn: "" };
    t.requests.push(r); save(caseData, t); return { request: r };
  }
  function updateRequest(caseData, id, f = {}) {
    const t = read(caseData), r = t.requests.find(x => x.id === id);
    if (!r) return { error: `No request ${id}.` };
    if ("answeredOn" in f) { if (str(f.answeredOn) && !ISO.test(str(f.answeredOn))) return { error: "answeredOn should be YYYY-MM-DD." }; r.answeredOn = str(f.answeredOn); }
    if ("fee" in f) r.fee = dollars(f.fee);
    if ("answer" in f) { r.answer = str(f.answer); if (r.answer && !r.answeredOn) r.answeredOn = todayIso(); }
    if (r.what === "copy" && r.answer && !t.gotCopyOn && /got|received|sent|attached|copy/i.test(r.answer)) t.gotCopyOn = r.answeredOn;
    save(caseData, t); return { request: r };
  }
  function attachProof(caseData, list = [], errorId = "") {
    const t = read(caseData), x = t.errors.find(e => e.id === errorId);
    if (!x) return { error: `No item ${errorId}.` };
    x.proof = uids([...x.proof, ...list]); save(caseData, t); return { proof: x.proof };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (!t.reportNo) out.push("Add the report number; the agency, insurers and the court will ask for it.");
    if (!t.gotCopyOn && !t.requests.some(r => r.what === "copy")) out.push("Ask for a copy of the report first, so you can see exactly what it says.");
    if (t.errors.length && !t.requests.some(r => r.what === "correction" || r.what === "supplement")) out.push("Agencies usually won't rewrite an officer's opinions, but many will fix factual errors (names, dates, plates) and add your own written statement to the file. Ask for both.");
    if (t.errors.some(x => !x.proof.length)) out.push("Attach proof to each error where you can (ID, insurance card, photos, receipts, a witness's contact).");
    if (t.myRole === "accused") out.push("You're named as a suspect: anything you add to the report can be used in a case. Consider talking to a lawyer (a public defender if you're charged) before submitting a statement.");
    if (t.kind === "crash") out.push("Insurers rely on the crash report. Send them your supplemental statement and any correction too.");
    for (const r of t.requests) if (!r.answer && r.sentOn && today > addDays(r.sentOn, FOLLOW_UP_DAYS)) out.push(`No answer to "${REQUESTS[r.what]}" sent ${r.sentOn}: follow up with the records unit.`);
    out.push("Body camera video and 911 recordings are asked for through Public records requests.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const head = (t, today, re) => p(longDate(today)) + p(`To: ${esc(t.agency) || "[police department]"}, Records Unit`)
    + p(`Re: ${re}<br>Report ${esc(t.reportNo) || "[number]"}${t.incidentOn ? `, incident on ${longDate(t.incidentOn)}` : ""}${t.officer ? `, Officer ${esc(t.officer)}${t.badge ? ` #${esc(t.badge)}` : ""}` : ""}`);
  function copyHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "Request for a copy of a police report")
      + p(`I am the ${esc(ROLES[t.myRole].toLowerCase())} in this report. Please send me a complete copy, including any narrative, diagrams, photographs and supplements. Please tell me any fee before processing.`) + sign(name);
  }
  function supplementHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), proof = [...new Set(t.errors.flatMap(x => x.proof))];
    return head(t, today, "Supplemental statement for the report")
      + p("Please add this written statement to the report file.")
      + p("[In your own words, what happened, in order, with times and places.]")
      + (t.errors.length ? p("Facts the report leaves out or gets wrong:") + `<ul>${t.errors.map(x => `<li>${esc(x.should)}</li>`).join("")}</ul>` : "")
      + (proof.length ? p("Attached:") + `<ul>${proof.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "")
      + p("I declare that this statement is true to the best of my knowledge.") + sign(name);
  }
  function correctionHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData);
    const rows = t.errors.length ? `<ol>${t.errors.map(x => `<li><strong>${esc(ERRORS[x.kind])}.</strong> ${x.says ? `The report says: “${esc(x.says)}.” ` : ""}It should say: “${esc(x.should)}.”${x.proof.length ? ` Proof: ${x.proof.map(u => esc(label(u))).join(", ")}.` : ""}</li>`).join("")}</ol>` : p("[Each error: what the report says, what it should say, and the proof.]");
    return head(t, today, "Request to correct factual errors in a police report")
      + p("I ask the department to correct these factual errors in the report:") + rows
      + p("If the report can't be changed, please attach this letter and my supplemental statement to it, and tell me in writing.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData);
    return t.requests.filter(r => !r.answer && r.sentOn).map(r => ({ id: `plr-follow-${r.id}`, type: "deadline", kind: "police-report", title: `Follow up: ${REQUESTS[r.what].toLowerCase()}`, due: addDays(r.sentOn, FOLLOW_UP_DAYS), rule: `${FOLLOW_UP_DAYS} days after asking`, steps: ["Call or write the records unit and note who you spoke to."], servedOn: r.sentOn, method: "", count: 1, done: false }));
  }

  return { KINDS, ROLES, ERRORS, REQUESTS, TAG, read, set, addError, removeError, addRequest, updateRequest, attachProof, warnings, copyHtml, supplementHtml, correctionHtml, deadlineEntries, money };
});
