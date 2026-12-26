// Social Security disability appeal (#813): each decision and the 60-day appeal clock, the medical sources and whether
// their records were asked for, received and sent in, the 5-day evidence rule before a hearing, and a hearing outline.
// SSA has its own forms (SSA-561, HA-501, HA-520); the letters here go with them. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DisabilityAppeal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PROGRAMS = { ssdi: "SSDI (Disability Insurance)", ssi: "SSI (Supplemental Security Income)", both: "Both" };
  const LEVELS = {
    initial: { label: "Initial decision", next: "reconsideration" },
    reconsideration: { label: "Reconsideration", next: "hearing", form: "SSA-561", cite: "20 C.F.R. §§ 404.909, 416.1409" },
    hearing: { label: "Hearing before an administrative law judge", next: "council", form: "HA-501", cite: "20 C.F.R. §§ 404.933, 416.1433" },
    council: { label: "Appeals Council review", next: "court", form: "HA-520", cite: "20 C.F.R. §§ 404.968, 416.1468" },
    court: { label: "Federal district court", next: null, form: "Complaint in federal court", cite: "42 U.S.C. § 405(g); 20 C.F.R. §§ 404.981, 416.1481" }
  };
  const DECISIONS = { pending: "Waiting", denied: "Denied", partial: "Partly favorable", approved: "Approved", dismissed: "Dismissed" };
  const SOURCE_KINDS = { doctor: "Doctor", specialist: "Specialist", hospital: "Hospital or ER", clinic: "Clinic", therapist: "Therapist or counselor", pharmacy: "Pharmacy", other: "Other" };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const arr = v => (Array.isArray(v) ? v : []);
  const addDays = (d, n) => iso(ms(d) + n * 86400000);
  function minusBusinessDays(d, n) {
    let t = ms(d), left = n;
    while (left > 0) { t -= 86400000; const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) left--; }
    return iso(t);
  }

  const TEXT = ["claimant", "claimNumber", "office", "conditions", "workHistory", "dailyLife"];
  const DATES = ["onsetOn", "lastInsuredOn", "hearingOn"];
  function read(caseData) {
    const t = caseData && caseData.disabilityAppeal && typeof caseData.disabilityAppeal === "object" ? caseData.disabilityAppeal : {};
    const out = { program: PROGRAMS[t.program] ? t.program : "ssdi", decisions: arr(t.decisions), sources: arr(t.sources) };
    TEXT.concat(DATES).forEach(k => { out[k] = t[k] || ""; });
    return out;
  }
  function store(caseData) {
    if (!caseData.disabilityAppeal || typeof caseData.disabilityAppeal !== "object") caseData.disabilityAppeal = {};
    return caseData.disabilityAppeal;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, fields = {}) {
    if (fields.program && !PROGRAMS[fields.program]) return { error: "Program is ssdi, ssi or both." };
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData);
    TEXT.concat(DATES, ["program"]).forEach(k => { if (fields[k] !== undefined) t[k] = str(fields[k]); });
    return { appeal: read(caseData) };
  }
  const DEC_DATES = ["noticeOn", "receivedOn", "appealedOn"];
  function checkDecision(f) {
    if (f.level && !LEVELS[f.level]) return `Level is one of: ${Object.keys(LEVELS).join(", ")}.`;
    if (f.decision && !DECISIONS[f.decision]) return `Decision is one of: ${Object.keys(DECISIONS).join(", ")}.`;
    for (const k of DEC_DATES) if (f[k] && !isDate(f[k])) return `${k} should be YYYY-MM-DD.`;
    return "";
  }
  function addDecision(caseData, fields = {}) {
    const bad = checkDecision(fields);
    if (bad) return { error: bad };
    if (!fields.level) return { error: "Which level was this decision at?" };
    const t = store(caseData); t.decisions = arr(t.decisions);
    const d = { id: nextId(t.decisions, "D"), level: fields.level, decision: fields.decision || "denied" };
    DEC_DATES.forEach(k => { d[k] = str(fields[k]); });
    d.note = str(fields.note);
    t.decisions.push(d);
    return { decision: d };
  }
  function updateDecision(caseData, id, fields = {}) {
    const d = arr(store(caseData).decisions).find(x => x.id === id);
    if (!d) return { error: `No decision ${id}.` };
    const bad = checkDecision(fields);
    if (bad) return { error: bad };
    ["level", "decision", "note"].concat(DEC_DATES).forEach(k => { if (fields[k] !== undefined) d[k] = str(fields[k]); });
    return { decision: d };
  }
  const SRC_DATES = ["from", "to", "requestedOn", "receivedOn", "submittedOn"];
  function addSource(caseData, fields = {}) {
    if (!str(fields.name)) return { error: "Name the doctor, clinic or hospital." };
    if (fields.kind && !SOURCE_KINDS[fields.kind]) return { error: `Kind is one of: ${Object.keys(SOURCE_KINDS).join(", ")}.` };
    for (const k of SRC_DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData); t.sources = arr(t.sources);
    const s = { id: nextId(t.sources, "M"), name: str(fields.name), address: str(fields.address), kind: fields.kind || "doctor", treats: str(fields.treats) };
    SRC_DATES.forEach(k => { s[k] = str(fields[k]); });
    t.sources.push(s);
    return { source: s };
  }
  function updateSource(caseData, id, fields = {}) {
    const s = arr(store(caseData).sources).find(x => x.id === id);
    if (!s) return { error: `No source ${id}.` };
    for (const k of SRC_DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    ["name", "address", "kind", "treats"].concat(SRC_DATES).forEach(k => { if (fields[k] !== undefined) s[k] = str(fields[k]); });
    return { source: s };
  }
  function remove(caseData, list, id) {
    if (!["decisions", "sources"].includes(list)) return false;
    const t = store(caseData), before = arr(t[list]).length;
    t[list] = arr(t[list]).filter(x => x.id !== id);
    return t[list].length !== before;
  }

  /** For each unfavorable decision: the next level, the form and the 60-day deadline (receipt presumed 5 days after the notice) */
  function appeals(caseData) {
    return read(caseData).decisions.filter(d => ["denied", "partial", "dismissed"].includes(d.decision) && LEVELS[d.level].next).map(d => {
      const received = d.receivedOn || (d.noticeOn ? addDays(d.noticeOn, 5) : "");
      const next = LEVELS[LEVELS[d.level].next];
      return { id: d.id, level: d.level, nextLevel: LEVELS[d.level].next, label: next.label, form: next.form, cite: next.cite, received, due: received ? addDays(received, 60) : "", appealedOn: d.appealedOn };
    });
  }
  /** The last day to send evidence before the hearing (5 business days before it) */
  const evidenceDue = caseData => { const t = read(caseData); return t.hearingOn ? minusBusinessDays(t.hearingOn, 5) : ""; };

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    appeals(caseData).forEach(a => {
      if (!a.appealedOn && a.due && a.due < today) out.push(`The ${a.label.toLowerCase()} request was due ${a.due}. A late request needs good cause (20 C.F.R. § 404.911); otherwise a new application may be the path.`);
      else if (!a.appealedOn && a.due) out.push(`Ask for ${a.label.toLowerCase()} (${a.form}) by ${a.due}.`);
      if (!a.due) out.push("Enter the date on the denial notice to count the 60 days.");
    });
    if (t.program !== "ssi" && !t.lastInsuredOn) out.push("For SSDI, find your date last insured (on your earnings record or the denial); disability must start before it.");
    if (t.program !== "ssi" && t.lastInsuredOn && t.onsetOn && t.onsetOn > t.lastInsuredOn) out.push(`The onset date ${t.onsetOn} is after the date last insured ${t.lastInsuredOn}; SSDI may not be available, though SSI might be.`);
    if (!t.sources.length) out.push("List every doctor, clinic and hospital that treated you, with dates.");
    t.sources.filter(s => !s.requestedOn).forEach(s => out.push(`${s.name}: records not asked for yet.`));
    t.sources.filter(s => s.requestedOn && !s.receivedOn && addDays(s.requestedOn, 30) < today).forEach(s => out.push(`${s.name}: asked ${s.requestedOn}, nothing received after 30 days; follow up.`));
    const due = evidenceDue(caseData);
    if (due) {
      const unsent = t.sources.filter(s => !s.submittedOn);
      if (unsent.length) out.push(`Send all evidence by ${due} (5 business days before the hearing, 20 C.F.R. § 404.935); not sent yet: ${unsent.map(s => s.name).join(", ")}.`);
    }
    if (t.sources.some(s => s.kind !== "pharmacy") && !t.sources.some(s => s.kind === "specialist")) out.push("A statement from a treating doctor about what you can and can't do (sitting, standing, lifting, concentrating) is often the most useful evidence.");
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const claimLine = t => `${esc(t.claimant || "[Your name]")}${t.claimNumber ? `, claim number ending ${esc(String(t.claimNumber).replace(/\D/g, "").slice(-4))}` : ""}`;

  function recordsRequestHtml(caseData, id, { today = todayIso() } = {}) {
    const t = read(caseData), s = t.sources.find(x => x.id === id);
    if (!s) return "";
    return `<p>${esc(fmt(today))}</p><p>${esc(s.name)}<br>Medical Records<br>${esc(s.address || "[Address]")}</p>
<p><strong>Re: Request for my medical records</strong></p>
<p>I ask for a complete copy of my records${s.from ? ` from ${esc(fmt(s.from))}` : ""}${s.to ? ` through ${esc(fmt(s.to))}` : " to the present"}, including office notes, test results, imaging reports, and any statements about my limitations. I need them for a Social Security disability appeal.</p>
<p>I have the right to these records under HIPAA (45 C.F.R. § 164.524). A signed authorization is enclosed. Please tell me of any fee before copying.</p>
<p>Sincerely,<br><br>${esc(t.claimant || "[Your name]")}<br>[Date of birth, address, phone]</p>`;
  }

  function evidenceLetterHtml(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), list = t.sources.filter(s => s.receivedOn);
    return `<p>${esc(fmt(today))}</p><p>${esc(t.office || "[Hearing office]")}</p>
<p><strong>Re: ${claimLine(t)}; evidence for the hearing${t.hearingOn ? ` on ${esc(fmt(t.hearingOn))}` : ""}</strong></p>
<p>Enclosed is evidence for the record:</p>
<ol>${list.map(s => `<li>${esc(s.name)} (${esc(SOURCE_KINDS[s.kind].toLowerCase())})${s.from || s.to ? `, ${esc(fmt(s.from))}${s.to ? ` to ${esc(fmt(s.to))}` : ""}` : ""}</li>`).join("") || "<li>[records]</li>"}</ol>
${t.sources.some(s => !s.receivedOn) ? `<p>I have asked for records from ${t.sources.filter(s => !s.receivedOn).map(s => esc(s.name)).join(", ")} and have not received them yet; I will send them as soon as they arrive.</p>` : ""}
<p>Sincerely,<br><br>${esc(t.claimant || "[Your name]")}</p>`;
  }

  function hearingOutlineHtml(caseData) {
    const t = read(caseData);
    const Q = ["What is the main reason you can't work?", "When did you last work, and why did you stop?", "What did you do at each job in the last 5 years, and how heavy was it?", "How long can you sit, stand and walk at one time?", "How much can you lift and carry?", "What medicines do you take, and what side effects do you have?", "What does a typical day look like?", "Who helps you with chores, shopping or personal care?", "How often do you have bad days, and what happens on them?", "Have you followed the treatment your doctors prescribed? If not, why not?"];
    return `<h2>Hearing outline: ${claimLine(t)}</h2>
<p><em>Bring this to the hearing to keep track. Answer the judge's questions honestly and in your own words.</em></p>
<h3>The claim</h3><ul><li>Program: ${esc(PROGRAMS[t.program])}</li>${t.onsetOn ? `<li>Disabled since: ${esc(fmt(t.onsetOn))}</li>` : ""}${t.lastInsuredOn ? `<li>Date last insured: ${esc(fmt(t.lastInsuredOn))}</li>` : ""}</ul>
<h3>Conditions</h3><p>${esc(t.conditions || "[each condition and how it limits you]")}</p>
<h3>Treatment</h3><ul>${t.sources.map(s => `<li>${esc(s.name)}${s.treats ? `: ${esc(s.treats)}` : ""}${s.from ? ` (since ${esc(fmt(s.from))})` : ""}</li>`).join("") || "<li>[doctors and dates]</li>"}</ul>
<h3>Work</h3><p>${esc(t.workHistory || "[jobs in the last 5 years and what they required]")}</p>
<h3>Daily life</h3><p>${esc(t.dailyLife || "[a typical day, help you need, bad days]")}</p>
<h3>Questions the judge often asks</h3><ol>${Q.map(q => `<li>${esc(q)}</li>`).join("")}</ol>
<p><em>Information, not legal advice. Many disability representatives work for a fee only if you win.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    appeals(caseData).filter(a => !a.appealedOn && a.due && a.due >= today).forEach(a => out.push({ id: `ssa-appeal-${a.id}`, type: "filing", kind: "ssa-appeal", title: `Ask for ${a.label.toLowerCase()} (${a.form})`, due: a.due, rule: `${a.cite}: 60 days from receiving the notice (presumed 5 days after its date)`, steps: [`File ${a.form} online, by mail or at the office, and keep proof.`], servedOn: a.received, method: "", count: 1, done: false }));
    const due = evidenceDue(caseData);
    if (due && due >= today) out.push({ id: "ssa-evidence", type: "filing", kind: "ssa-evidence", title: "Send all evidence for the hearing", due, rule: "20 C.F.R. §§ 404.935, 416.1435: at least 5 business days before the hearing", steps: ["Send every record you have and list what's still coming."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { PROGRAMS, LEVELS, DECISIONS, SOURCE_KINDS, read, set, addDecision, updateDecision, addSource, updateSource, remove, appeals, evidenceDue, warnings, recordsRequestHtml, evidenceLetterHtml, hearingOutlineHtml, deadlineEntries };
});
