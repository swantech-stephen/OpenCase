// Your own health records (#947). HIPAA's right of access (45 C.F.R. 164.524) lets a patient get copies of their
// records from a doctor, hospital, pharmacy or health plan. This keeps each request, the 30-day answer date and the
// one 30-day extension, flags fees above what HHS guidance allows, files the records that come back as exhibits, and
// drafts the request, a follow-up and an HHS Office for Civil Rights complaint summary.
//
//   caseData.healthRecordsAccess = { requests: [{ id, holder, kind: "provider"|"plan", records, dates, format, sentOn,
//     sentHow, extensionOn, feeQuoted (cents), perPage: true|false, deniedOn, deniedWhy, receivedOn, received: [uid],
//     notes }] }
//
// Pure logic with no DOM code, shared by the browser (window.HealthRecordsAccess) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HealthRecordsAccess = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const bool = v => v === true || v === "true";

  const KINDS = { provider: "Doctor, hospital, clinic or pharmacy", plan: "Health plan or insurer" };
  const FORMATS = { electronic: "Electronic copy (email, portal, download)", paper: "Paper copy", either: "Either" };
  const SENT_HOW = { portal: "Patient portal", email: "Email", mail: "Mail", fax: "Fax", inPerson: "In person" };
  const FLAT_FEE = 650; // HHS: a flat fee of up to $6.50 is one allowed way to charge for electronic copies of electronic records
  const RESPOND_DAYS = 30, EXTENSION_DAYS = 30, OCR_DAYS = 180;
  const TEXT = {
    respond: "A provider or plan has 30 days to give access, and may take one 30-day extension only if it tells you in writing, within the first 30 days, why and when (45 C.F.R. 164.524(b)(2)).",
    fee: "The fee can only be a reasonable, cost-based fee for copying labor, supplies, postage and a summary you agreed to; not search, retrieval or a per-page fee for electronic copies. HHS guidance allows a flat fee of up to $6.50 for electronic copies of electronic records (164.524(c)(4)).",
    noBill: "They can't refuse because you owe a bill, didn't say why you want the records, or won't come in person.",
    ocr: "A complaint to the HHS Office for Civil Rights is filed within 180 days of when you knew of the problem (45 C.F.R. 160.306(b)(3)); OCR can extend that for good cause.",
    subpoena: "Records about the other side, or a third party, come by subpoena or authorization instead (Subpoenas)."
  };

  function readRequest(x) {
    return {
      id: str(x.id), holder: str(x.holder), kind: KINDS[x.kind] ? x.kind : "provider", records: str(x.records), dates: str(x.dates),
      format: FORMATS[x.format] ? x.format : "", sentOn: date(x.sentOn), sentHow: SENT_HOW[x.sentHow] ? x.sentHow : "",
      extensionOn: date(x.extensionOn), feeQuoted: cents(x.feeQuoted), perPage: bool(x.perPage), deniedOn: date(x.deniedOn), deniedWhy: str(x.deniedWhy),
      receivedOn: date(x.receivedOn), received: (Array.isArray(x.received) ? x.received : []).map(str).filter(Boolean), notes: str(x.notes)
    };
  }
  function read(caseData) {
    const t = caseData && caseData.healthRecordsAccess && typeof caseData.healthRecordsAccess === "object" ? caseData.healthRecordsAccess : {};
    return { requests: (Array.isArray(t.requests) ? t.requests : []).filter(x => x && str(x.id) && str(x.holder)).map(readRequest) };
  }
  const save = (caseData, t) => { caseData.healthRecordsAccess = t; return t; };
  const nextId = t => `H${t.requests.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;

  function check(f) {
    for (const k of ["sentOn", "extensionOn", "deniedOn", "receivedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("kind" in f && str(f.kind) && !KINDS[f.kind]) return `kind is one of ${Object.keys(KINDS).join(", ")}.`;
    if ("format" in f && str(f.format) && !FORMATS[f.format]) return `format is one of ${Object.keys(FORMATS).join(", ")}.`;
    if ("sentHow" in f && str(f.sentHow) && !SENT_HOW[f.sentHow]) return `sentHow is one of ${Object.keys(SENT_HOW).join(", ")}.`;
    if ("holder" in f && !str(f.holder)) return "Who has the records?";
    return "";
  }
  function apply(x, f) {
    for (const k of ["holder", "records", "dates", "deniedWhy", "notes", "kind", "format", "sentHow", "sentOn", "extensionOn", "deniedOn", "receivedOn"]) if (k in f) x[k] = str(f[k]);
    if ("feeQuoted" in f) x.feeQuoted = dollars(f.feeQuoted); // input is always dollars; stored as cents
    if ("perPage" in f) x.perPage = bool(f.perPage);
    return readRequest(x);
  }
  function add(caseData, f = {}) {
    if (!str(f.holder)) return { error: "Who has the records? (the doctor, hospital or plan)" };
    const err = check(f); if (err) return { error: err };
    const t = read(caseData), x = apply({ id: nextId(t), kind: "provider" }, f);
    t.requests.push(x); save(caseData, t);
    return { request: x };
  }
  function update(caseData, rid, f = {}) {
    const t = read(caseData), i = t.requests.findIndex(x => x.id === rid);
    if (i < 0) return { error: `No request ${rid}.` };
    const err = check(f); if (err) return { error: err };
    t.requests[i] = apply(t.requests[i], f); save(caseData, t);
    return { request: t.requests[i] };
  }
  function remove(caseData, rid) {
    const t = read(caseData), n = t.requests.length;
    t.requests = t.requests.filter(x => x.id !== rid);
    if (t.requests.length === n) return { error: `No request ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }
  function find(caseData, rid) { return read(caseData).requests.find(x => x.id === rid) || null; }
  function markReceived(caseData, rid, uids = [], on = todayIso()) {
    const t = read(caseData), x = t.requests.find(r => r.id === rid);
    if (!x) return { error: `No request ${rid}.` };
    x.received = [...new Set([...x.received, ...uids.map(str).filter(Boolean)])];
    if (!x.receivedOn) x.receivedOn = date(on) || todayIso();
    save(caseData, t);
    return { request: x };
  }
  const tagOf = r => `records-${r.id}`;

  /** The answer date: 30 days from the request, or 60 when they gave written notice of an extension in time */
  function status(r, { today = todayIso() } = {}) {
    if (!r.sentOn) return { kind: "draft", text: "Not sent yet" };
    const first = addDays(r.sentOn, RESPOND_DAYS);
    const extended = !!(r.extensionOn && r.extensionOn <= first);
    const due = extended ? addDays(r.sentOn, RESPOND_DAYS + EXTENSION_DAYS) : first;
    const ocrBy = addDays(due, OCR_DAYS);
    if (r.receivedOn) return { kind: "received", due, extended, text: `Received ${r.receivedOn}` };
    if (r.deniedOn) return { kind: "denied", due, extended, ocrBy: addDays(r.deniedOn, OCR_DAYS), text: `Denied ${r.deniedOn}` };
    if (today > due) return { kind: "late", due, extended, ocrBy, text: `Late: due ${due}` };
    return { kind: "waiting", due, extended, text: `Due ${due}${extended ? " (extended)" : ""}` };
  }
  function feeIssue(r) {
    if (r.perPage && r.format !== "paper") return "A per-page fee for electronic copies isn't allowed.";
    if (r.feeQuoted > FLAT_FEE && r.format === "electronic") return `${money(r.feeQuoted)} for an electronic copy is above the $6.50 flat fee HHS allows; they may charge more only with a cost-based calculation they can explain.`;
    return "";
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (!t.requests.length) out.push("Add a request for each doctor, hospital, pharmacy or plan. Ask in writing and keep a copy.");
    t.requests.forEach(r => {
      const s = status(r, { today }), who = r.holder;
      if (!r.sentOn) out.push(`${who}: add the date you sent the request to start the 30 days.`);
      if (r.extensionOn && s.due && !s.extended) out.push(`${who}: the extension notice came after the first 30 days, so it doesn't extend the deadline.`);
      if (s.kind === "late") out.push(`${who}: no records by ${s.due}. Send the follow-up; an OCR complaint is due by ${s.ocrBy}.`);
      if (s.kind === "denied") out.push(`${who}: denied${r.deniedWhy ? ` (${r.deniedWhy})` : ""}. Most denials must be in writing with the reason and how to ask for a review (164.524(d)); an OCR complaint is due by ${s.ocrBy}.`);
      const fee = feeIssue(r); if (fee) out.push(`${who}: ${fee}`);
      if (r.receivedOn && !r.received.length) out.push(`${who}: add the records you received as exhibits so they're in the case.`);
    });
    out.push(TEXT.respond, TEXT.fee, TEXT.noBill, TEXT.subpoena, "Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (name, extra = "") => p(`${esc(name) || "[your name]"}${extra}`);
  const what = r => `${esc(r.records) || "my complete medical record, including notes, test results, imaging reports and billing records"}${r.dates ? `, for ${esc(r.dates)}` : ""}`;
  const fmt = r => (r.format === "paper" ? "on paper" : r.format === "either" ? "electronically if you keep them that way, otherwise on paper" : "electronically (by email or download), in the form I ask for if you can readily produce it");
  function requestHtml(r, { name = "", today = todayIso() } = {}) {
    return p(longDate(today)) + p(`To: ${esc(r.holder)}, Medical Records / Privacy Officer`)
      + p(`Re: Request for access to my health information${name ? ` (${esc(name)})` : ""}`)
      + p(`Under the HIPAA Privacy Rule, 45 C.F.R. 164.524, I ask for a copy of ${what(r)}.`)
      + p(`Please provide the records ${fmt(r)}. If there is a fee, please tell me the amount in advance; it must be a reasonable, cost-based fee as 164.524(c)(4) allows.`)
      + p("Please respond within 30 days, as 164.524(b)(2) requires.")
      + sign(name, "<br>Date of birth: [date of birth]<br>[address, phone, email]");
  }
  function followUpHtml(r, { name = "", today = todayIso() } = {}) {
    const s = status(r, { today });
    return p(longDate(today)) + p(`To: ${esc(r.holder)}, Medical Records / Privacy Officer`)
      + p(`Re: Follow-up on my request for access to my health information${r.sentOn ? ` sent ${longDate(r.sentOn)}` : ""}`)
      + p(`On ${longDate(r.sentOn) || "[date]"} I asked${r.sentHow ? ` by ${esc(SENT_HOW[r.sentHow].toLowerCase())}` : ""} for a copy of ${what(r)}.${s.due ? ` Under 45 C.F.R. 164.524(b)(2) the records were due by ${longDate(s.due)}.` : ""}`)
      + (feeIssue(r) ? p(`The fee you quoted, ${money(r.feeQuoted)}, does not appear to be the reasonable, cost-based fee 164.524(c)(4) allows. Please explain how it was calculated or adjust it.`) : "")
      + p("Please send the records within 10 days. If I do not receive them, I will file a complaint with the HHS Office for Civil Rights.") + sign(name);
  }
  function ocrComplaintHtml(r, { name = "", today = todayIso() } = {}) {
    const s = status(r, { today });
    const facts = [
      r.sentOn ? `On ${longDate(r.sentOn)} I asked ${r.holder}${r.sentHow ? ` by ${SENT_HOW[r.sentHow].toLowerCase()}` : ""} for a copy of my health records${r.records ? ` (${r.records})` : ""}.` : "",
      r.extensionOn ? `They sent an extension notice on ${longDate(r.extensionOn)}${s.extended ? "" : ", after the first 30 days"}.` : "",
      s.kind === "late" ? `As of ${longDate(today)} I have not received the records; they were due by ${longDate(s.due)}.` : "",
      r.deniedOn ? `On ${longDate(r.deniedOn)} they denied the request${r.deniedWhy ? `: ${r.deniedWhy}` : ""}.` : "",
      feeIssue(r) ? `They quoted a fee of ${money(r.feeQuoted)}${r.perPage ? " charged per page" : ""}${r.format === "electronic" ? " for an electronic copy" : ""}.` : ""
    ].filter(Boolean);
    return p("To: U.S. Department of Health and Human Services, Office for Civil Rights (ocrportal.hhs.gov)")
      + p(`Covered entity: ${esc(r.holder)} (${esc(KINDS[r.kind].toLowerCase())})`)
      + p("Complaint: denial of, or failure to timely provide, access to my health information (45 C.F.R. 164.524).")
      + (facts.length ? `<ul>${facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul>` : p("[What happened]"))
      + p("Copies of my request and any reply are attached.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    read(caseData).requests.forEach(r => {
      const s = status(r, { today });
      if (s.kind === "waiting" || s.kind === "late") out.push({ id: `hra-due-${r.id}`, type: "watch", kind: "health-records", title: `Health records due from ${r.holder}`, due: s.due, rule: `45 C.F.R. 164.524(b)(2): 30 days${s.extended ? ", plus one 30-day extension" : ""}`, steps: ["Not received? Send the follow-up from Your health records."], servedOn: r.sentOn, method: "", count: 1, done: false });
      if (s.ocrBy && (s.kind === "late" || s.kind === "denied")) out.push({ id: `hra-ocr-${r.id}`, type: "deadline", kind: "health-records", title: `HHS OCR complaint about ${r.holder}`, due: s.ocrBy, rule: "45 C.F.R. 160.306(b)(3): 180 days from when you knew", steps: ["Draft the OCR complaint from Your health records and file it at ocrportal.hhs.gov."], servedOn: "", method: "", count: 1, done: false });
    });
    return out;
  }

  return { KINDS, FORMATS, SENT_HOW, FLAT_FEE, TEXT, read, add, update, remove, find, markReceived, tagOf, status, feeIssue, warnings, requestHtml, followUpHtml, ocrComplaintHtml, deadlineEntries, money };
});
