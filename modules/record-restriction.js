// Clearing a record (#807): each arrest or case with its outcome, a state checklist to start from (record restriction,
// sealing, expunction), waiting periods computed from the dates entered, what to gather, requests and their status, and
// letters. The court, prosecutor or agency decides eligibility; every rule here is a starting point to check.
// Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RecordRestriction = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const NON_CONVICTION = new Set(["dismissed", "nolle", "acquitted", "not-charged", "diversion"]);
  const OUTCOMES = { dismissed: "Dismissed", nolle: "Nolle prossed / dropped", acquitted: "Found not guilty", "not-charged": "Never charged", diversion: "Diversion or first offender completed", convicted: "Convicted", pending: "Still pending" };
  const LEVELS = { misdemeanor: "Misdemeanor", felony: "Felony", other: "Other / not sure" };
  const STATES = {
    GA: { name: "Georgia", law: "O.C.G.A. § 35-3-37 (record restriction)", how: "For arrests that didn't end in a conviction, ask the prosecutor's office (or the arresting agency if no case was filed) to restrict the record; for eligible misdemeanor convictions, petition the court that sentenced you.",
      rules: [
        { when: r => NON_CONVICTION.has(r.outcome), years: 0, from: "dispositionOn", text: "Arrests that didn't end in a conviction can usually be restricted; some dismissals have waiting periods or exceptions (for example when other charges in the same case led to a conviction)." },
        { when: r => r.outcome === "convicted" && r.level === "misdemeanor", years: 4, from: "sentenceDoneOn", text: "Many misdemeanor convictions can be restricted by petition 4 years after the sentence is complete with no new convictions; some offenses (family violence, DUI, sex offenses, others) are excluded." },
        { when: r => r.outcome === "convicted" && r.level === "felony", years: null, text: "Felony convictions are generally not eligible, except after a pardon for some offenses." } ] },
    FL: { name: "Florida", law: "Fla. Stat. § 943.0585 (expunction) and § 943.059 (sealing)", how: "Apply to FDLE for a certificate of eligibility first, then petition the court. Generally only one sealing or expunction in a lifetime, and not if you were ever adjudicated guilty of a crime.",
      rules: [
        { when: r => NON_CONVICTION.has(r.outcome), years: 0, from: "dispositionOn", text: "Dismissed or dropped charges and acquittals may be expunged if you have no prior adjudication of guilt." },
        { when: r => r.outcome === "convicted", years: null, text: "Only cases where adjudication was withheld can be sealed; an adjudication of guilt usually makes this unavailable. Some offenses are excluded." } ] },
    NC: { name: "North Carolina", law: "N.C. Gen. Stat. § 15A-146 (dismissals) and § 15A-145.5 (nonviolent convictions)", how: "File the AOC petition form with the clerk in the county of the charge.",
      rules: [
        { when: r => NON_CONVICTION.has(r.outcome), years: 0, from: "dispositionOn", text: "Dismissed charges and not-guilty findings can usually be expunged; many dismissals are expunged automatically." },
        { when: r => r.outcome === "convicted" && r.level === "misdemeanor", years: 5, from: "sentenceDoneOn", text: "One nonviolent misdemeanor can be expunged 5 years after the conviction or sentence ends, whichever is later; more with longer waits." },
        { when: r => r.outcome === "convicted" && r.level === "felony", years: 10, from: "sentenceDoneOn", text: "One nonviolent felony may be expunged 10 years after the sentence ends; others have longer waits or aren't eligible." } ] },
    CA: { name: "California", law: "Cal. Penal Code § 1203.4 (dismissal after probation) and § 851.8 / § 851.91 (arrest records)", how: "File the petition in the court where you were convicted; arrests without a conviction may be sealed by petition.",
      rules: [
        { when: r => NON_CONVICTION.has(r.outcome), years: 0, from: "dispositionOn", text: "Arrests that didn't end in a conviction can usually be sealed; many are sealed automatically." },
        { when: r => r.outcome === "convicted", years: 0, from: "sentenceDoneOn", text: "After probation is complete you can usually petition to dismiss the conviction; some offenses and state prison sentences are excluded." } ] },
    TX: { name: "Texas", law: "Texas expunction law (Code of Criminal Procedure) and orders of nondisclosure (Tex. Gov't Code ch. 411, subch. E-1)", how: "Expunction is a petition in district court; nondisclosure is a petition in the court that placed you on deferred adjudication.",
      rules: [
        { when: r => ["dismissed", "nolle", "acquitted", "not-charged"].includes(r.outcome), years: null, text: "Acquittals and many dismissed or never-filed charges can be expunged; dismissals often have waiting periods tied to the statute of limitations or the offense level." },
        { when: r => r.outcome === "diversion", years: null, text: "Completed deferred adjudication may qualify for an order of nondisclosure, with a waiting period by offense." },
        { when: r => r.outcome === "convicted", years: null, text: "Most convictions can't be expunged; some first-time misdemeanors may qualify for nondisclosure." } ] },
    US: { name: "Another state", law: "the state's record clearing law", how: "Look up the state's record sealing or expungement law and the court's forms.", rules: [] }
  };
  const KINDS = { agency: "Request to a prosecutor or agency", court: "Petition to a court", certificate: "Certificate of eligibility", background: "Dispute with a background check company" };
  const STATUS = { draft: "Not sent", pending: "Waiting", granted: "Granted", denied: "Denied" };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const arr = v => (Array.isArray(v) ? v : []);
  const addYears = (d, y) => { const t = new Date(ms(d)); t.setUTCFullYear(t.getUTCFullYear() + y); return iso(t); };
  const addDays = (d, n) => iso(ms(d) + n * 86400000);

  function read(caseData) {
    const t = caseData && caseData.recordRestriction && typeof caseData.recordRestriction === "object" ? caseData.recordRestriction : {};
    return { state: STATES[t.state] ? t.state : "", name: t.name || "", otherNames: t.otherNames || "", dob: t.dob || "", records: arr(t.records), requests: arr(t.requests) };
  }
  function store(caseData) {
    if (!caseData.recordRestriction || typeof caseData.recordRestriction !== "object") caseData.recordRestriction = {};
    return caseData.recordRestriction;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, fields = {}) {
    if (fields.state && !STATES[fields.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (fields.dob && !isDate(fields.dob)) return { error: "Date of birth should be YYYY-MM-DD." };
    const t = store(caseData);
    ["state", "name", "otherNames", "dob"].forEach(k => { if (fields[k] !== undefined) t[k] = str(fields[k]); });
    return { record: read(caseData) };
  }
  const RECORD_FIELDS = ["agency", "court", "caseNumber", "charge", "arrestOn", "dispositionOn", "sentenceDoneOn", "outcome", "level", "note"];
  function checkRecord(r) {
    for (const k of ["arrestOn", "dispositionOn", "sentenceDoneOn"]) if (r[k] && !isDate(r[k])) return `${k} should be YYYY-MM-DD.`;
    if (r.outcome && !OUTCOMES[r.outcome]) return `Outcome is one of: ${Object.keys(OUTCOMES).join(", ")}.`;
    if (r.level && !LEVELS[r.level]) return "Level is misdemeanor, felony or other.";
    return "";
  }
  function addRecord(caseData, fields = {}) {
    if (!str(fields.charge)) return { error: "What was the charge?" };
    const bad = checkRecord(fields);
    if (bad) return { error: bad };
    const t = store(caseData); t.records = arr(t.records);
    const r = { id: nextId(t.records, "A") };
    RECORD_FIELDS.forEach(k => { r[k] = str(fields[k]); });
    r.outcome = r.outcome || "pending"; r.level = r.level || "misdemeanor";
    t.records.push(r);
    return { arrest: r };
  }
  function updateRecord(caseData, id, fields = {}) {
    const r = arr(store(caseData).records).find(x => x.id === id);
    if (!r) return { error: `No record ${id}.` };
    const bad = checkRecord(fields);
    if (bad) return { error: bad };
    RECORD_FIELDS.forEach(k => { if (fields[k] !== undefined) r[k] = str(fields[k]); });
    return { arrest: r };
  }
  function addRequest(caseData, { recordId = "", kind = "agency", to, sentOn = "", status = "draft", decidedOn = "" } = {}) {
    if (!KINDS[kind]) return { error: `Kind is one of: ${Object.keys(KINDS).join(", ")}.` };
    if (!STATUS[status]) return { error: `Status is one of: ${Object.keys(STATUS).join(", ")}.` };
    if ((sentOn && !isDate(sentOn)) || (decidedOn && !isDate(decidedOn))) return { error: "Dates should be YYYY-MM-DD." };
    const t = store(caseData); t.requests = arr(t.requests);
    if (recordId && !arr(t.records).some(r => r.id === recordId)) return { error: `No record ${recordId}.` };
    const q = { id: nextId(t.requests, "Q"), recordId, kind, to: str(to), sentOn, status: sentOn && status === "draft" ? "pending" : status, decidedOn };
    t.requests.push(q);
    return { request: q };
  }
  function updateRequest(caseData, id, fields = {}) {
    const q = arr(store(caseData).requests).find(x => x.id === id);
    if (!q) return { error: `No request ${id}.` };
    if (fields.status && !STATUS[fields.status]) return { error: `Status is one of: ${Object.keys(STATUS).join(", ")}.` };
    for (const k of ["sentOn", "decidedOn"]) if (fields[k] && !isDate(fields[k])) return { error: "Dates should be YYYY-MM-DD." };
    ["to", "sentOn", "status", "decidedOn"].forEach(k => { if (fields[k] !== undefined) q[k] = str(fields[k]); });
    return { request: q };
  }
  function remove(caseData, list, id) {
    if (!["records", "requests"].includes(list)) return false;
    const t = store(caseData), before = arr(t[list]).length;
    t[list] = arr(t[list]).filter(x => x.id !== id);
    if (list === "records") t.requests = arr(t.requests).filter(q => q.recordId !== id);
    return t[list].length !== before;
  }

  /** Per record: the state's starting-point note, the earliest date to check, and what's missing */
  function review(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state];
    return t.records.map(r => {
      const rule = s ? s.rules.find(x => x.when(r)) : null;
      const from = rule && rule.from ? r[rule.from] : "";
      const earliest = rule && rule.years != null && from ? addYears(from, rule.years) : "";
      const missing = [];
      if (r.outcome === "pending") missing.push("the case is still pending");
      if (!r.dispositionOn && r.outcome !== "pending" && r.outcome !== "not-charged") missing.push("the disposition date");
      if (r.outcome === "convicted" && !r.sentenceDoneOn) missing.push("the date the sentence was finished");
      if (!r.caseNumber && r.outcome !== "not-charged") missing.push("the case number");
      return { id: r.id, charge: r.charge, outcome: r.outcome, note: rule ? rule.text : s ? "No starting point listed for this outcome; check the state's law." : "Pick the state.", earliest, ready: earliest ? earliest <= today : null, missing };
    });
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], out = [];
    if (!t.state) out.push("Pick the state where the arrest or case happened; each state has its own law.");
    if (t.records.some(r => r.outcome === "pending")) out.push("A pending case usually blocks clearing other records until it ends.");
    review(caseData, { today }).forEach(x => {
      if (x.missing.length) out.push(`${x.charge}: still need ${x.missing.join(", ")}.`);
      if (x.earliest && !x.ready) out.push(`${x.charge}: the waiting period may not end until ${x.earliest}.`);
    });
    if (t.records.length) out.push("Gather a certified disposition from the clerk for each case, and an identity history (rap sheet) from the state; some processes need fingerprints and fees.");
    if (s) out.push(`To check: ${s.law}. ${s.how}`);
    if (t.requests.some(q => q.status === "granted")) out.push("After an order is granted, background check companies may still have the old record; send each one a dispute with a copy of the order.");
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const recordLine = r => `${esc(r.charge)}${r.caseNumber ? `, case no. ${esc(r.caseNumber)}` : ""}${r.agency ? `, arrested by ${esc(r.agency)}` : ""}${r.arrestOn ? ` on ${esc(fmt(r.arrestOn))}` : ""}; ${esc(OUTCOMES[r.outcome].toLowerCase())}${r.dispositionOn ? ` on ${esc(fmt(r.dispositionOn))}` : ""}`;
  const who = t => `${esc(t.name || "[Your full name]")}${t.otherNames ? ` (also known as ${esc(t.otherNames)})` : ""}${t.dob ? `, date of birth ${esc(fmt(t.dob))}` : ""}`;

  function requestHtml(caseData, { to = "", recordIds, today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state];
    const list = t.records.filter(r => (!arr(recordIds).length || recordIds.includes(r.id)) && r.outcome !== "pending");
    return `<p>${esc(fmt(today))}</p><p>${esc(to || "[Prosecutor's office or arresting agency]")}<br>[Address]</p>
<p><strong>Re: Request to ${t.state === "GA" ? "restrict" : t.state === "CA" ? "seal" : "clear"} criminal history record${list.length > 1 ? "s" : ""}</strong></p>
<p>I, ${who(t)}, ask that the following record${list.length > 1 ? "s" : ""} be ${t.state === "GA" ? "restricted" : "sealed or expunged"}${s && t.state !== "US" ? ` under ${esc(s.law)}` : ""}:</p>
<ol>${list.map(r => `<li>${recordLine(r)}</li>`).join("") || "<li>[charge, case number, agency, date and outcome]</li>"}</ol>
<p>Enclosed are copies of the disposition${list.length > 1 ? "s" : ""} and any form or fee required. Please tell me if anything else is needed, and send me notice of the decision.</p>
<p>Sincerely,<br><br>${esc(t.name || "[Your name]")}<br>[Address, phone and email]</p>`;
  }

  function petitionOutlineHtml(caseData, { recordIds } = {}) {
    const t = read(caseData), s = STATES[t.state];
    const list = t.records.filter(r => !arr(recordIds).length || recordIds.includes(r.id));
    const rv = review(caseData);
    return `<h2>Outline: petition to ${t.state === "GA" ? "restrict" : "seal or expunge"} a record</h2>
<p><em>Use the court's own form if it has one. This outline lists what such a petition usually covers.</em></p>
<ol>
<li><strong>Petitioner:</strong> ${who(t)}.</li>
<li><strong>The record${list.length > 1 ? "s" : ""}:</strong><ul>${list.map(r => `<li>${recordLine(r)}${r.court ? ` (${esc(r.court)})` : ""}${r.sentenceDoneOn ? `; sentence completed ${esc(fmt(r.sentenceDoneOn))}` : ""}</li>`).join("") || "<li>[each case]</li>"}</ul></li>
<li><strong>Why it qualifies:</strong> ${esc(s ? s.law : "[the state's law]")}. ${list.map(r => { const x = rv.find(v => v.id === r.id); return x ? esc(x.note) : ""; }).join(" ")}</li>
<li><strong>Waiting period:</strong> ${list.map(r => { const x = rv.find(v => v.id === r.id); return x && x.earliest ? `${esc(r.charge)}: on or after ${esc(fmt(x.earliest))}` : `${esc(r.charge)}: [check]`; }).join("; ") || "[check]"}.</li>
<li><strong>No disqualifying history:</strong> [state any facts required, such as no new convictions since the sentence ended].</li>
<li><strong>Why it matters:</strong> [jobs, housing, licenses or school the record has affected].</li>
<li><strong>Request:</strong> an order directing the agencies that hold the record to ${t.state === "GA" ? "restrict" : "seal or expunge"} it.</li>
<li><strong>Attachments:</strong> certified disposition, identity history (rap sheet), any certificate of eligibility, proof of service on the prosecutor.</li>
</ol>
<p><em>Information, not legal advice.</em></p>`;
  }

  function backgroundDisputeHtml(caseData, { company = "", today = todayIso() } = {}) {
    const t = read(caseData);
    const granted = t.requests.filter(q => q.status === "granted");
    const list = t.records.filter(r => granted.some(q => q.recordId === r.id) || !granted.some(q => q.recordId));
    return `<p>${esc(fmt(today))}</p><p>${esc(company || "[Background check company]")}<br>[Address]</p>
<p><strong>Re: Dispute of inaccurate criminal record information</strong></p>
<p>I, ${who(t)}, dispute the following record in my file. It has been ${t.state === "GA" ? "restricted" : "sealed or expunged"} by order${granted.some(q => q.decidedOn) ? ` dated ${granted.filter(q => q.decidedOn).map(q => esc(fmt(q.decidedOn))).join(", ")}` : ""}, a copy of which is enclosed, and may no longer be reported:</p>
<ol>${list.map(r => `<li>${recordLine(r)}</li>`).join("") || "<li>[record]</li>"}</ol>
<p>Under the Fair Credit Reporting Act, 15 U.S.C. § 1681i, please reinvestigate, delete this record, and send me the results and an updated copy of my report within 30 days. Please also tell anyone who received a report including it in the past two years for employment, or six months for other purposes, that it has been deleted.</p>
<p>Sincerely,<br><br>${esc(t.name || "[Your name]")}<br>[Address, phone and email]</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    t.requests.filter(q => q.kind === "background" && q.status === "pending" && q.sentOn).forEach(q => {
      const due = addDays(q.sentOn, 30);
      if (due >= today) out.push({ id: `record-dispute-${q.id}`, type: "watch", kind: "record-dispute", title: `${q.to || "Background check company"}: answer to the dispute due`, due, rule: "15 U.S.C. § 1681i(a)(1): 30 days to reinvestigate", steps: ["If there's no answer or the record stays, complain to the CFPB and keep copies."], servedOn: q.sentOn, method: "", count: 1, done: false });
    });
    review(caseData, { today }).filter(x => x.earliest && !x.ready).forEach(x => out.push({ id: `record-eligible-${x.id}`, type: "watch", kind: "record-eligible", title: `${x.charge}: waiting period may end`, due: x.earliest, rule: "Computed from the dates entered; check the state's law", steps: ["Check eligibility again and gather the disposition."], servedOn: "", method: "", count: 1, done: false }));
    return out;
  }

  return { STATES, OUTCOMES, LEVELS, KINDS, STATUS, read, set, addRecord, updateRecord, addRequest, updateRequest, remove, review, warnings, requestHtml, petitionOutlineHtml, backgroundDisputeHtml, deadlineEntries };
});
