// Public records requests (#459): ask a police department, agency or city for records under the federal FOIA or a
// state's open-records law. Draft the letter from the case, track when it was sent, the response time the law lists,
// the agency's reply and any appeal, and file what comes back as evidence linked to the request. Suggestions of
// records to ask for come from the chronology and stay suggestions until the person adds them.
//
//   caseData.recordsRequests = [{ id: "PR1", law, agency, contact, records: [text], dateFrom, dateTo, people, places,
//     reportNumbers, feeWaiver, feeReason, sentOn, method, reply, replyOn, outcome, appealSentOn, received: [uid], closed }]
//
// The laws' details were entered from memory and are marked unchecked: each has a link to its text.
// Pure logic, no DOM code; shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RecordsRequests = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const Dates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  // "Oct 12, 2025" parses as local midnight: read the local date back, since toISOString() would give the day
  // before for anyone east of UTC
  const isoOf = v => { const s = str(v); if (ISO.test(s)) return s; const d = new Date(s); return s && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : ""; };
  const pretty = d => (ISO.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

  // respond: { days, business } or null when the law only says "promptly"; appeal: days after the denial, or null
  const LAWS = {
    US: { name: "Freedom of Information Act", cite: "5 U.S.C. § 552", for: "federal agencies",
      respond: { days: 20, business: true, cite: "5 U.S.C. § 552(a)(6)(A)(i)" },
      feeWaiver: { cite: "5 U.S.C. § 552(a)(4)(A)(iii)", text: "Disclosure is in the public interest because it is likely to contribute significantly to public understanding of the operations or activities of the government and is not primarily in my commercial interest." },
      appeal: { days: 90, cite: "5 U.S.C. § 552(a)(6)(A)(i)(III)(aa)", to: "The agency's FOIA appeals office" },
      source: "https://www.foia.gov/how-to.html" },
    GA: { name: "Georgia Open Records Act", cite: "O.C.G.A. § 50-18-70 et seq.", for: "Georgia state and local agencies, including police",
      respond: { days: 3, business: true, cite: "O.C.G.A. § 50-18-71(b)(1)(A)" },
      feeWaiver: null, appeal: null, source: "https://law.georgia.gov/key-issues/open-government" },
    FL: { name: "Florida Public Records Law", cite: "Fla. Stat. ch. 119", for: "Florida state and local agencies",
      respond: null, respondText: "The law requires a prompt response but sets no number of days.",
      feeWaiver: null, appeal: null, source: "https://www.myfloridalegal.com/open-government" },
    TX: { name: "Texas Public Information Act", cite: "Tex. Gov't Code ch. 552", for: "Texas state and local governments",
      respond: { days: 10, business: true, cite: "Tex. Gov't Code § 552.221, § 552.301", note: "to produce the records or ask the Attorney General for a ruling" },
      feeWaiver: { cite: "Tex. Gov't Code § 552.267", text: "Providing these records primarily benefits the general public." },
      appeal: null, source: "https://www.texasattorneygeneral.gov/open-government" },
    CA: { name: "California Public Records Act", cite: "Cal. Gov. Code § 7920.000 et seq.", for: "California state and local agencies",
      respond: { days: 10, business: false, cite: "Cal. Gov. Code § 7922.535", note: "to say whether it will release the records; extendable by 14 days" },
      feeWaiver: null, appeal: null, source: "https://oag.ca.gov/" }
  };
  const OTHER = { name: "the state public records law", cite: "", for: "state and local agencies", respond: null,
    respondText: "This law's response time isn't on record here; check the statute.", feeWaiver: null, appeal: null, source: "" };
  const lawOf = (id) => LAWS[id] || OTHER;
  const OUTCOMES = { "": "No reply yet", acknowledged: "Acknowledged", partial: "Partly granted", granted: "Granted", denied: "Denied", "no-records": "No records found", fees: "Fee estimate sent" };

  const list = caseData => (Array.isArray(caseData.recordsRequests) ? caseData.recordsRequests : (caseData.recordsRequests = []));
  const find = (caseData, id) => list(caseData).find(r => str(r.id).toLowerCase() === str(id).toLowerCase()) || null;
  const tagOf = r => `Records request ${r.id}`;
  const lines = v => (Array.isArray(v) ? v : str(v).split(/\n+/)).map(t => str(t).replace(/^\s*(\d+[.)]|[-*•])\s*/, "")).filter(Boolean).slice(0, 40);

  function clean(f) {
    return {
      law: LAWS[f.law] || f.law === "other" ? f.law : "US",
      agency: str(f.agency).slice(0, 200), contact: str(f.contact).slice(0, 400),
      records: lines(f.records), dateFrom: isoOf(f.dateFrom), dateTo: isoOf(f.dateTo),
      people: str(f.people).slice(0, 400), places: str(f.places).slice(0, 400), reportNumbers: str(f.reportNumbers).slice(0, 200),
      feeWaiver: !!f.feeWaiver && f.feeWaiver !== "false", feeReason: str(f.feeReason).slice(0, 1000),
      sentOn: isoOf(f.sentOn), method: str(f.method).slice(0, 60),
      reply: str(f.reply).slice(0, 4000), replyOn: isoOf(f.replyOn), outcome: OUTCOMES[f.outcome] != null ? str(f.outcome) : "",
      appealSentOn: isoOf(f.appealSentOn), closed: !!f.closed && f.closed !== "false"
    };
  }
  function add(caseData, fields) {
    const c = clean(fields);
    if (!c.agency) return { error: "Name the agency to ask." };
    if (!c.records.length) return { error: "Describe the records you want, one per line." };
    const n = list(caseData).reduce((m, r) => Math.max(m, Number(str(r.id).replace(/\D/g, "")) || 0), 0) + 1;
    const r = { id: `PR${n}`, ...c, received: [], createdFrom: str(fields.createdFrom), suggestion: str(fields.suggestion) };
    list(caseData).push(r);
    return { request: r };
  }
  function edit(caseData, id, fields) {
    const r = find(caseData, id);
    if (!r) return { error: `No records request ${id}.` };
    const c = clean({ ...r, ...fields });
    if (!c.agency) return { error: "Name the agency to ask." };
    Object.assign(r, c);
    return { request: r };
  }

  /** When the agency's answer is due: { due, text, cite } (due "" when the law sets no days) */
  function responseDue(r) {
    const law = lawOf(r.law);
    if (!r.sentOn) return { due: "", text: "Not sent yet.", cite: "" };
    if (!law.respond) return { due: "", text: law.respondText || "", cite: "" };
    const D = Dates();
    const out = D.computeDeadline({ start: r.sentOn, amount: law.respond.days, business: law.respond.business });
    return { due: out ? out.date : "", cite: law.respond.cite,
      text: `${law.respond.days} ${law.respond.business ? "business " : ""}days after it was received${law.respond.note ? `, ${law.respond.note}` : ""} (${law.respond.cite}). Counted from the date sent; the clock starts when the agency receives it.` };
  }
  /** The last day to appeal a denial, where the law lists an administrative appeal */
  function appealDue(r) {
    const law = lawOf(r.law);
    if (!law.appeal || !["denied", "partial", "no-records"].includes(r.outcome) || !r.replyOn) return { due: "", cite: "" };
    const out = Dates().computeDeadline({ start: r.replyOn, amount: law.appeal.days });
    return { due: out ? out.date : "", cite: law.appeal.cite, to: law.appeal.to };
  }

  function status(r, today) {
    if (r.closed) return { state: "closed", text: "Closed" };
    if (r.appealSentOn) return { state: "appealed", text: `Appealed ${r.appealSentOn}` };
    if ((r.received || []).length && r.outcome !== "partial") return { state: "received", text: `${r.received.length} record${r.received.length === 1 ? "" : "s"} received` };
    if (r.outcome) return { state: r.outcome === "denied" ? "denied" : "replied", text: `${OUTCOMES[r.outcome]}${r.replyOn ? ` ${r.replyOn}` : ""}${(r.received || []).length ? `; ${r.received.length} received` : ""}` };
    if (!r.sentOn) return { state: "draft", text: "Not sent yet" };
    const due = responseDue(r).due;
    if (due && today && due < today) return { state: "overdue", text: `No reply; it was due ${due}` };
    return { state: "sent", text: `Sent ${r.sentOn}${due ? `; reply due ${due}` : ""}` };
  }

  /** The request letter, filled from the record */
  function letterHtml(caseData, r, { requester = "", address = "", email = "", today = "" } = {}) {
    const law = lawOf(r.law);
    const span = r.dateFrom && r.dateTo && r.dateFrom !== r.dateTo ? `from ${pretty(r.dateFrom)} through ${pretty(r.dateTo)}` : r.dateFrom ? `on ${pretty(r.dateFrom)}` : "";
    const about = [
      span && `Dates: ${span}.`, r.places && `Location: ${r.places}.`, r.people && `People involved: ${r.people}.`,
      r.reportNumbers && `Report or case numbers: ${r.reportNumbers}.`
    ].filter(Boolean);
    const waiver = r.feeWaiver ? (law.feeWaiver ? `<p>I request a waiver of fees under ${esc(law.feeWaiver.cite)}. ${esc(r.feeReason || law.feeWaiver.text)}</p>`
      : `<p>I ask that any fees be waived or reduced${r.feeReason ? `: ${esc(r.feeReason)}` : ""}. If fees will exceed $25, please tell me the estimate before doing the work.</p>`)
      : `<p>If fees will exceed $25, please tell me the estimate before doing the work.</p>`;
    return `<p>${esc(pretty(today) || today)}</p>
      <p>${esc(r.agency)}${r.contact ? `<br>${esc(r.contact).replace(/\n/g, "<br>")}` : ""}</p>
      <p><strong>Re: Public records request under the ${esc(law.name)}${law.cite ? ` (${esc(law.cite)})` : ""}</strong></p>
      <p>To the records custodian:</p>
      <p>Under the ${esc(law.name)}, I request copies of the following records:</p>
      <ol>${r.records.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
      ${about.length ? `<p>To help locate them: ${about.map(esc).join(" ")}</p>` : ""}
      <p>Electronic copies by email are preferred. If any part of a record is withheld, please release the rest, and identify what was withheld and the exemption relied on.</p>
      ${waiver}
      ${law.respond ? `<p>The law provides for a response within ${law.respond.days} ${law.respond.business ? "business " : ""}days${law.respond.note ? ` ${esc(law.respond.note)}` : ""}.</p>` : ""}
      <p>Thank you,</p>
      <p>${esc(requester || "____________________")}${address ? `<br>${esc(address).replace(/\n/g, "<br>")}` : ""}${email ? `<br>${esc(email)}` : ""}</p>`;
  }

  /** An appeal letter for a denial, where the law lists one */
  function appealHtml(caseData, r, { requester = "", today = "" } = {}) {
    const law = lawOf(r.law);
    return `<p>${esc(pretty(today) || today)}</p><p>${esc(law.appeal ? law.appeal.to : "")}${r.agency ? `, ${esc(r.agency)}` : ""}</p>
      <p><strong>Re: Appeal of the response to my records request${r.sentOn ? ` sent ${esc(pretty(r.sentOn))}` : ""}</strong></p>
      <p>I appeal the ${esc(({ denied: "denial", partial: "partial denial", "no-records": "response that no records were found", fees: "fee estimate" })[r.outcome] || "response")} dated ${esc(pretty(r.replyOn))}${law.appeal ? ` under ${esc(law.appeal.cite)}` : ""}. I asked for:</p>
      <ol>${r.records.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
      <p>[Say why the records should be released: for example, that the search was too narrow, an exemption doesn't apply, or the non-exempt parts can be separated and released.]</p>
      <p>Thank you,</p><p>${esc(requester || "____________________")}</p>`;
  }

  // Records the chronology suggests, by what it mentions
  const SUGGEST = [
    { re: /\b(police|officer|deputy|sheriff|trooper|arrest(?:ed)?|cops?)\b/i, agency: "Police department", records: ["The incident or offense report and any supplemental reports", "Body-worn and in-car camera video", "The 911 call recording and the computer-aided dispatch (CAD) log"] },
    { re: /\b(911|ambulance|ems|paramedics?|fire department|firefighters?)\b/i, agency: "911 / emergency communications center", records: ["The 911 call recording and the computer-aided dispatch (CAD) log"] },
    { re: /\b(crash|collision|car accident|wreck|traffic)\b/i, agency: "Police department or state patrol", records: ["The crash report", "Traffic camera or intersection video, if any was kept"] },
    { re: /\b(inspect(?:ion|or)|code enforcement|permit|building department|zoning)\b/i, agency: "City or county building and code enforcement office", records: ["Permits, inspection reports and code enforcement complaints for the property"] },
    { re: /\b(jail|booking|detention|inmate)\b/i, agency: "Sheriff's office (jail)", records: ["Booking records and jail call or visitation logs"] },
    { re: /\b(school|teacher|principal|district)\b/i, agency: "School district", records: ["Incident reports and communications about the incident"] },
    { re: /\b(dfcs|cps|child protective|social services|caseworker)\b/i, agency: "Child protective services", records: ["Records about you or your child that the law lets you receive"] }
  ];
  const REPORT_NO = /\b(?:report|case|incident|citation)\s*(?:no\.?|number|#)\s*:?\s*([A-Z0-9][A-Z0-9-]{2,})/gi;

  /** Records to ask for, suggested from the chronology: [{ key, agency, records, dateFrom, dateTo, reportNumbers, from: [labels] }] */
  function suggestions(caseData) {
    const timeline = Array.isArray(caseData && caseData.timeline) ? caseData.timeline : [];
    const used = new Set(list(caseData).map(r => str(r.suggestion)).filter(Boolean));
    const have = list(caseData).map(r => `${str(r.agency).toLowerCase()}|`);
    const by = new Map();
    timeline.forEach((t, i) => {
      if (!t || typeof t !== "object") return;
      const text = `${str(t.event || t.description)} ${str(t.notes)}`;
      SUGGEST.forEach(s => {
        if (!s.re.test(text)) return;
        const key = s.agency;
        const g = by.get(key) || { key, agency: s.agency, records: s.records.slice(), dates: [], numbers: new Set(), from: [] };
        const d = isoOf(t.date); if (d) g.dates.push(d);
        let m; REPORT_NO.lastIndex = 0;
        while ((m = REPORT_NO.exec(text))) g.numbers.add(m[1]);
        g.from.push(`Chronology ${i + 1}`);
        by.set(key, g);
      });
    });
    return [...by.values()].map(g => {
      const dates = g.dates.sort();
      return { key: g.key, agency: g.agency, records: g.records, dateFrom: dates[0] || "", dateTo: dates[dates.length - 1] || "",
        reportNumbers: [...g.numbers].join(", "), from: g.from.slice(0, 8) };
    }).filter(s => !used.has(s.key) && !have.includes(`${s.agency.toLowerCase()}|`));
  }

  /** Deadline entries (agency replies due, appeal windows), for DeadlineRules.list */
  function deadlineEntries(caseData) {
    const out = [];
    list(caseData).forEach(r => {
      if (r.closed) return;
      const due = responseDue(r);
      if (r.sentOn && due.due && !r.outcome && !(r.received || []).length) {
        out.push({ id: `records-${r.id}`, type: "court", kind: "records", title: `${r.agency}'s reply to records request ${r.id}`, due: due.due, rule: due.cite,
          servedOn: r.sentOn, method: "", count: 1, done: false, steps: [due.text, "The laws' days were entered from memory; check the statute."] });
      }
      const ap = appealDue(r);
      if (ap.due && !r.appealSentOn) {
        out.push({ id: `records-appeal-${r.id}`, type: "court", kind: "records", title: `Appeal of records request ${r.id} (${OUTCOMES[r.outcome].toLowerCase()})`, due: ap.due, rule: ap.cite,
          servedOn: r.replyOn, method: "", count: 1, done: false, steps: [`An appeal goes to ${ap.to.charAt(0).toLowerCase()}${ap.to.slice(1)} (${ap.cite}).`, "Entered from memory; check the statute."] });
      }
    });
    return out;
  }

  return { LAWS, OUTCOMES, lawOf, list, find, add, edit, tagOf, responseDue, appealDue, status, letterHtml, appealHtml, suggestions, deadlineEntries };
});
