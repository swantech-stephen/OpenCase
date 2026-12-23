// Police misconduct (#870). Someone mistreated by police: excessive force, an unlawful search or arrest, property
// taken, or abusive conduct. Keeps the date, place, agency, the officers (name, badge, car), what happened, injuries,
// witnesses and where video may be, and the steps taken: a complaint to internal affairs or a civilian review board,
// a public records request for reports and video, and a preservation demand. Time limits: a civil rights claim under
// 42 U.S.C. § 1983 borrows the state's personal injury period (Wallace v. Kato, 549 U.S. 384 (2007)); state claims
// against a city, county or State may need a notice of claim first (presuit-notices.js). Kept as:
//
//   caseData.policeMisconduct = { happenedOn, place, agency, agencyKind: ""|city|county|state|federal|campus|other,
//     force, search, arrest, property, abuse (true/false), narrative, injured, injuries, medicalOn, photos,
//     charged: ""|none|pending|dismissed|convicted, witnesses, bodycam, dashcam, bystander, business (true/false),
//     complaintTo: ""|ia|board|chief|other, complaintFiledOn, complaintNumber, recordsRequestedOn, preservationSentOn,
//     piYears, notes, officers: [{ id, name, badge, car, did }] }
//
// Pure logic with no DOM code, shared by the browser (window.PoliceMisconduct) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PoliceMisconduct = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => {
    const [y, m, day] = d.split("-").map(Number), last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
    return `${y + n}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);
  const truthy = v => v === true || v === "true" || v === "on";
  const limitations = () => (typeof module === "object" && module.exports ? require("./limitations") : (typeof self !== "undefined" ? self.Limitations : null));

  const AGENCY = { city: "City police", county: "Sheriff or county police", state: "State police or patrol", federal: "Federal agents", campus: "Campus or school police", other: "Other" };
  const CHARGED = { none: "Not charged", pending: "Charges pending", dismissed: "Charges dismissed or acquitted", convicted: "Convicted or pleaded guilty" };
  const COMPLAINT_TO = { ia: "Internal affairs", board: "Civilian review board", chief: "The chief or sheriff", other: "Other" };
  const WHAT = { force: "Excessive force", search: "An unlawful search", arrest: "An unlawful stop or arrest", property: "Property taken or damaged", abuse: "Abusive or discriminatory conduct" };
  const VIDEO = { bodycam: "Body cameras", dashcam: "Dash cameras", bystander: "Bystanders' phones", business: "Nearby businesses' cameras" };
  const TEXT = ["place", "agency", "narrative", "injuries", "witnesses", "complaintNumber", "notes"];
  const DATES = ["happenedOn", "medicalOn", "complaintFiledOn", "recordsRequestedOn", "preservationSentOn"];
  const FLAGS = [...Object.keys(WHAT), ...Object.keys(VIDEO), "injured", "photos"];
  const PICK = { agencyKind: AGENCY, charged: CHARGED, complaintTo: COMPLAINT_TO };

  function read(caseData) {
    const t = caseData && caseData.policeMisconduct && typeof caseData.policeMisconduct === "object" ? caseData.policeMisconduct : {};
    const yrs = Number(t.piYears);
    const out = { piYears: Number.isFinite(yrs) && yrs > 0 && yrs <= 10 ? yrs : 0,
      officers: (Array.isArray(t.officers) ? t.officers : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), name: str(x.name), badge: str(x.badge), car: str(x.car), did: str(x.did) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    FLAGS.forEach(k => { out[k] = t[k] === true; });
    Object.entries(PICK).forEach(([k, map]) => { out[k] = map[t[k]] ? t[k] : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.policeMisconduct = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of Object.entries(PICK)) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of: ${Object.keys(map).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 5000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    FLAGS.forEach(k => { if (k in f) t[k] = truthy(f[k]); });
    Object.keys(PICK).forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("piYears" in f) { const n = Number(f.piYears); t.piYears = Number.isFinite(n) && n > 0 && n <= 10 ? n : 0; }
    save(caseData, t);
    return { record: t };
  }

  function addOfficer(caseData, f = {}) {
    if (!str(f.name) && !str(f.badge) && !str(f.car)) return { error: "Give a name, a badge number or a car number (a description in \"did\" helps if you have none)." };
    const t = read(caseData), o = { id: id(), name: str(f.name).slice(0, 200), badge: str(f.badge).slice(0, 50), car: str(f.car).slice(0, 50), did: str(f.did).slice(0, 1000) };
    t.officers.push(o);
    save(caseData, t);
    return { officer: o };
  }
  function removeOfficer(caseData, oid) {
    const t = read(caseData), n = t.officers.length;
    t.officers = t.officers.filter(x => x.id !== oid);
    if (t.officers.length === n) return { error: `No officer ${oid}.` };
    save(caseData, t);
    return { removed: oid };
  }

  /** The state's personal injury period, which a § 1983 claim borrows: { years, cite, typed } */
  function period(caseData) {
    const t = read(caseData);
    if (t.piYears) return { years: t.piYears, cite: "the period you entered", typed: true };
    const juris = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase() || "GA";
    const L = limitations(), row = L && L.LIMITS && L.LIMITS[juris] && L.LIMITS[juris]["personal-injury"];
    return row ? { years: row.years, cite: row.cite, typed: false } : { years: 0, cite: "", typed: false };
  }

  function dates(caseData) {
    const t = read(caseData), p = period(caseData);
    return {
      limitBy: t.happenedOn && p.years ? addYears(t.happenedOn, p.years) : "",
      videoBy: t.happenedOn ? addDays(t.happenedOn, 30) : ""
    };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), p = period(caseData), out = [];
    if (t.injured && !t.medicalOn) out.push("Get medical care and ask that the injuries be written down. Photograph injuries the same day and again as bruises develop.");
    if (t.injured && !t.photos) out.push("Take dated photos of every injury and any damaged property, with something for scale.");
    if (!t.officers.length) out.push("Write down each officer's name, badge number and car number while you remember them. The incident report and video can fill in the rest.");
    if (!t.preservationSentOn && (t.bodycam || t.dashcam || t.business || !t.happenedOn)) out.push(`Video is often kept only 30 to 180 days, and a store's camera may record over itself in days. Send a preservation demand to the agency (and to any business) now${d.videoBy && d.videoBy >= today ? `, well before ${d.videoBy}` : ""}. See Preservation letters.`);
    if (!t.recordsRequestedOn) out.push("Ask for the incident or arrest report, use-of-force reports, dispatch (CAD) logs and 911 calls, and body and dash camera video with a public records request. Some records are withheld while a case is open; ask anyway and keep the answer. See Records requests.");
    if (t.charged === "pending") out.push("Charges are pending: anything you write in a complaint or request can be used in the criminal case. Talk with your criminal defense lawyer or public defender before filing a complaint or giving a statement.");
    if (t.charged === "convicted") out.push("A conviction matters: a civil rights claim that would mean the conviction was invalid generally can't go forward unless the conviction is overturned (Heck v. Humphrey, 512 U.S. 477 (1994)). Claims like excessive force during the arrest may still be possible.");
    if (!t.complaintFiledOn) out.push("You can file a written complaint with internal affairs, a civilian review board or the chief or sheriff. It doesn't start a lawsuit and doesn't stop the time limits. Ask for a complaint number.");
    if (t.agencyKind === "federal") out.push("Claims against federal officers are limited: most go through the Federal Tort Claims Act, which needs a written claim (Standard Form 95) within two years. See Claim against a government.");
    else if (t.agencyKind) out.push("State-law claims (like assault, battery or false arrest) against a city, county or State may need a written notice of claim first, sometimes within 90 or 180 days. See Claim against a government.");
    if (p.years) out.push(`Time limit for a federal civil rights claim (42 U.S.C. § 1983): it borrows the state's personal injury period, ${p.years} year${p.years === 1 ? "" : "s"} (${p.cite}${p.typed ? "" : "; check the statute"}), usually from the day of the incident${d.limitBy ? `, so about ${d.limitBy}` : ""}. A claim for an unlawful arrest can start at the first court appearance (Wallace v. Kato).`);
    else out.push("Enter your state's personal injury time limit (in years): a federal civil rights claim (42 U.S.C. § 1983) borrows it.");
    if (d.limitBy && d.limitBy < today) out.push(`The usual time limit (${d.limitBy}) has passed. Some situations pause it; check with a lawyer.`);
    out.push("Many civil rights lawyers take these cases without an upfront fee, and a court can order the other side to pay fees in a winning case (42 U.S.C. § 1988).");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const what = t => Object.keys(WHAT).filter(k => t[k]).map(k => WHAT[k].toLowerCase());
  const officerList = t => t.officers.map(o => [o.name || "an officer whose name I don't know", o.badge && `badge ${o.badge}`, o.car && `car ${o.car}`].filter(Boolean).join(", ") + (o.did ? ` (${o.did})` : ""));
  const when = t => `${t.happenedOn ? `on ${esc(longDate(t.happenedOn))}` : "on [date]"} at ${esc(t.place || "[place]")}`;
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address]<br>[Phone and email]`);

  /** Complaint to internal affairs, a review board or the chief */
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), kinds = what(t), offs = officerList(t);
    return p(esc(longDate(today))) + p(`${esc(COMPLAINT_TO[t.complaintTo] || "Internal Affairs")}<br>${esc(t.agency || "[Agency]")}<br>[Address]`) +
      p(`<strong>Re: Complaint about officer conduct ${when(t)}</strong>`) +
      p(`I am filing a complaint about the conduct of ${offs.length ? esc(offs.join("; ")) : "officers of your agency"} ${when(t)}.${kinds.length ? ` It involved ${esc(kinds.join(", "))}.` : ""}`) +
      p(`<strong>What happened:</strong> ${esc(t.narrative || "[Describe what happened, in order, with what was said and done]")}`) +
      (t.injured ? p(`<strong>Injuries:</strong> ${esc(t.injuries || "[describe]")}${t.medicalOn ? `. I was treated on ${esc(longDate(t.medicalOn))}.` : "."}`) : "") +
      (t.witnesses ? p(`<strong>Witnesses:</strong> ${esc(t.witnesses)}`) : "") +
      p("Please investigate, preserve all body camera and dash camera video, radio and dispatch records, and reports from this incident, give me a complaint number, and tell me in writing the outcome of the investigation.") + sign(name);
  }

  /** Public records request for reports and video */
  function recordsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), offs = officerList(t);
    const items = ["the incident, offense or arrest report and any supplements", "use-of-force and injury reports", "computer-aided dispatch (CAD) records, radio traffic and 911 calls",
      "body-worn camera and in-car (dash) camera video and audio from every officer present", "booking records and photos, if I was booked", "property and evidence records for anything taken"];
    return p(esc(longDate(today))) + p(`Records Custodian<br>${esc(t.agency || "[Agency]")}<br>[Address]`) +
      p(`<strong>Re: Public records request: incident ${when(t)}</strong>`) +
      p(`Under your state's public records law, I ask for copies of the following records about an incident ${when(t)}${offs.length ? ` involving ${esc(offs.join("; "))}` : ""}:`) +
      `<ol style="margin: 0 0 12pt 24pt;">${items.map(i => `<li>${i}</li>`).join("")}</ol>` +
      p("If any record is withheld, please tell me which one and the legal reason, and release the parts that can be released. Please tell me the cost before copying if it will be more than $25. Electronic copies are preferred.") + sign(name);
  }

  /** Preservation demand to the agency */
  function preservationHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), offs = officerList(t);
    return p(esc(longDate(today))) + p(`${esc(t.agency || "[Agency]")}<br>Attn: Chief, Sheriff or Legal Department<br>[Address]`) +
      p(`<strong>Re: Demand to preserve evidence: incident ${when(t)}</strong>`) +
      p(`I may bring a claim about an incident ${when(t)}${offs.length ? ` involving ${esc(offs.join("; "))}` : ""}. Please preserve, and suspend any routine deletion of, all evidence about it, including body-worn and in-car camera video and audio from every officer present, dispatch and radio records, 911 recordings, reports and supplements, use-of-force reviews, GPS and car location data, emails and text messages about the incident, and the officers' training and discipline records.`) +
      p("Deleting or overwriting this evidence after this notice may lead a court to impose sanctions. Please confirm in writing that it is being preserved.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), pr = period(caseData), out = [];
    const push = (eid, title, due, rule, steps = []) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "police-misconduct", title, due, rule, steps, servedOn: t.happenedOn, method: "", count: 1, done: false }); };
    if (!t.preservationSentOn) push("pmc-preserve", "Send a preservation demand for police video", d.videoBy, "Suggested: video is often kept only 30 to 180 days", ["Send the preservation demand to the agency and any business with cameras."]);
    push("pmc-limit", "Usual time limit for a civil rights claim (§ 1983)", d.limitBy, `${pr.years} years, the state's personal injury period (${pr.cite}); check the statute`);
    return out;
  }

  return { AGENCY, CHARGED, COMPLAINT_TO, WHAT, VIDEO, read, set, addOfficer, removeOfficer, period, dates, warnings, complaintHtml, recordsHtml, preservationHtml, deadlineEntries };
});
