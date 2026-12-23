// Disability access (#902). A person with a disability needs a reasonable accommodation or modification from a
// business, school, government office or court, or hit a physical or website barrier: the place, the barrier or the
// need, who was asked and what they said, photos and measurements, which law usually applies (ADA Title II for
// government, Title III for businesses open to the public, Section 504 for federally funded programs), the 180-day
// window for an agency complaint, and the state's time limit for a lawsuit (borrowed from personal injury). Kept as:
//
//   caseData.disabilityAccess = { placeKind: government|court|school|funded|business, place, address, state,
//     need: barrier|website|modification|animal|communication|other, describe, firstOn, measurements, notes,
//     events: [{ id, date, kind: asked|answered|denied|visit|followup|complaint, who, said }] }
//
// Pure logic with no DOM code, shared by the browser (window.DisabilityAccess) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DisabilityAccess = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);
  const lim = () => (typeof module === "object" && module.exports ? require("./limitations") : self.Limitations);

  const PLACE = { government: "State or local government office or program", court: "A court", school: "Public school or college", funded: "Program that gets federal money (hospital, nonprofit, housing authority)", business: "Business open to the public (store, restaurant, doctor, hotel, website)" };
  const NEED = { barrier: "Physical barrier (steps, parking, restroom, doorway)", website: "Website or app I can't use", modification: "A change to a rule or policy", animal: "Service animal turned away", communication: "Interpreter, captions, large print or another aid", other: "Something else" };
  const EVENT = { asked: "Asked", answered: "They answered", denied: "Denied", visit: "Went back", followup: "Followed up", complaint: "Filed a complaint" };
  const COMPLAINT_DAYS = 180;
  const LAWS = {
    government: { law: "ADA Title II", cite: "42 U.S.C. § 12132; 28 C.F.R. part 35", agency: "U.S. Department of Justice, Civil Rights Division (ada.gov) or the federal agency that funds the program", days: COMPLAINT_DAYS, rule: "28 C.F.R. § 35.170(a)" },
    court: { law: "ADA Title II", cite: "42 U.S.C. § 12132; 28 C.F.R. part 35", agency: "The court's ADA coordinator first; then the U.S. Department of Justice, Civil Rights Division (ada.gov)", days: COMPLAINT_DAYS, rule: "28 C.F.R. § 35.170(a)" },
    school: { law: "ADA Title II and Section 504", cite: "42 U.S.C. § 12132; 29 U.S.C. § 794", agency: "U.S. Department of Education, Office for Civil Rights", days: COMPLAINT_DAYS, rule: "34 C.F.R. § 100.7(b), applied by § 104.61" },
    funded: { law: "Section 504 of the Rehabilitation Act", cite: "29 U.S.C. § 794", agency: "The federal agency that funds the program (for hospitals, HHS Office for Civil Rights)", days: COMPLAINT_DAYS, rule: "45 C.F.R. § 80.7(b), applied by § 84.61" },
    business: { law: "ADA Title III", cite: "42 U.S.C. § 12182; 28 C.F.R. part 36", agency: "U.S. Department of Justice, Civil Rights Division (ada.gov)", days: 0, rule: "" }
  };

  function read(caseData) {
    const t = caseData && caseData.disabilityAccess && typeof caseData.disabilityAccess === "object" ? caseData.disabilityAccess : {};
    return {
      placeKind: PLACE[t.placeKind] ? t.placeKind : "", need: NEED[t.need] ? t.need : "",
      place: str(t.place), address: str(t.address), state: str(t.state).toUpperCase().slice(0, 2), describe: str(t.describe), measurements: str(t.measurements), notes: str(t.notes),
      firstOn: ISO.test(str(t.firstOn)) ? str(t.firstOn) : "",
      events: (Array.isArray(t.events) ? t.events : []).filter(x => x && typeof x === "object" && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), kind: EVENT[x.kind] ? x.kind : "asked", who: str(x.who), said: str(x.said) }))
        .sort((a, b) => a.date.localeCompare(b.date))
    };
  }
  const save = (caseData, t) => { caseData.disabilityAccess = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("placeKind" in f && str(f.placeKind) && !PLACE[f.placeKind]) return { error: `placeKind is one of: ${Object.keys(PLACE).join(", ")}.` };
    if ("need" in f && str(f.need) && !NEED[f.need]) return { error: `need is one of: ${Object.keys(NEED).join(", ")}.` };
    if ("firstOn" in f && str(f.firstOn) && !ISO.test(str(f.firstOn))) return { error: "firstOn should be YYYY-MM-DD." };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    ["placeKind", "need", "place", "address", "describe", "measurements", "notes", "firstOn"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    return { record: save(caseData, t) };
  }
  function addEvent(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (str(f.kind) && !EVENT[f.kind]) return { error: `kind is one of: ${Object.keys(EVENT).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), kind: str(f.kind) || "asked", who: str(f.who), said: str(f.said) };
    t.events.push(x); save(caseData, t);
    return { event: x };
  }
  function removeEvent(caseData, rid) {
    const t = read(caseData), n = t.events.length;
    t.events = t.events.filter(x => x.id !== rid);
    if (t.events.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  const stateOf = (caseData, t) => t.state || str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase().slice(0, 2);
  const law = caseData => { const t = read(caseData); return t.placeKind ? LAWS[t.placeKind] : null; };
  /** The latest denial (or the first barrier) starts the clocks. */
  function dates(caseData) {
    const t = read(caseData), L = law(caseData), denials = t.events.filter(x => x.kind === "denied"), start = denials.length ? denials[denials.length - 1].date : t.firstOn;
    const out = { start, complaintBy: "", limitBy: "", years: null, cite: "" };
    if (!start) return out;
    if (L && L.days) out.complaintBy = addDays(start, L.days);
    const Lim = lim(), p = Lim && Lim.periodFor(stateOf(caseData, t), "personal-injury");
    if (p) { out.years = p.years; out.cite = p.cite; out.limitBy = Lim.addYears(start, p.years); }
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), L = law(caseData), d = dates(caseData), out = [];
    if (!t.placeKind) out.push("Pick what kind of place this is; it decides which law usually applies.");
    if (!t.events.some(x => x.kind === "asked")) out.push("Ask in writing and keep a copy. A written request with the date, what you need and why makes the record.");
    if (t.need === "barrier" && !t.measurements) out.push("Measure and photograph the barrier (step height, door width, slope, parking space size) with something for scale.");
    if (t.need === "animal") out.push("Staff may ask only two questions about a service animal: is it required because of a disability, and what task is it trained to do (28 C.F.R. § 36.302(c)(6)). Write down what they asked.");
    if (t.placeKind === "business") out.push("Under federal law a Title III lawsuit can get the barrier fixed and fees, not money damages. Some states add damages; check your state's civil rights law.");
    if (d.complaintBy && d.complaintBy < today) out.push(`The ${COMPLAINT_DAYS}-day window for an agency complaint (${L.rule}) passed on ${d.complaintBy}. Agencies can extend it for good cause; say why in the complaint.`);
    if (!d.cite && t.placeKind) out.push("Pick your state to see the time limit for a lawsuit (ADA and Section 504 claims usually borrow the state's personal injury limit).");
    if (t.need === "communication" && t.placeKind === "court") out.push("For a hearing, also use Interpreter and accessibility requests to send the court's form in time.");
    out.push("Housing and jobs have their own rules: use Fair housing or Job discrimination charge for those.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}<br>[Address]<br>[Email or phone]`);
  const eventLine = x => `${longDate(x.date)}: ${EVENT[x.kind].toLowerCase()}${x.who ? ` (${esc(x.who)})` : ""}${x.said ? `: ${esc(x.said)}` : ""}`;
  const history = t => (t.events.length ? `${p("What has happened so far:")}<ul>${t.events.map(x => `<li>${eventLine(x)}</li>`).join("")}</ul>` : "");

  /** Request for an accommodation, modification, aid or barrier removal */
  function requestHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), L = law(caseData);
    return `${p(longDate(todayIso()))}${p(`${esc(t.place) || "[Name of the place]"}<br>${esc(t.address) || "[Address]"}`)}${p(`Re: Request for ${t.need === "barrier" ? "access" : "a reasonable modification"}${name ? ` for ${esc(name)}` : ""}`)}`
      + p("To whom it may concern:")
      + p(`I have a disability. ${t.describe ? esc(t.describe) : "[Describe the barrier or what you need, and how it affects your access.]"}`)
      + p(`I am asking for ${t.need === "barrier" ? "this barrier to be removed or for another way to get the same service" : t.need === "website" ? "the website or app to be made usable for me, or another way to get the same service in the meantime" : t.need === "communication" ? "an auxiliary aid or service so I can communicate effectively" : "a reasonable change to the rule or practice so I can take part"}.`)
      + (L ? p(`${L.law} (${L.cite}) requires this unless it would fundamentally alter the service or be an undue burden.`) : "")
      + p("Please reply in writing within 14 days, and tell me who is the right person if it isn't you.")
      + sign(name);
  }
  function followupHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), asked = t.events.find(x => x.kind === "asked");
    return `${p(longDate(todayIso()))}${p(`${esc(t.place) || "[Name of the place]"}<br>${esc(t.address) || "[Address]"}`)}${p("Re: Follow-up on my disability access request")}`
      + p(`I asked ${asked ? `on ${longDate(asked.date)}` : "earlier"} for ${t.need === "barrier" ? "access" : "a reasonable modification"}. ${t.describe ? esc(t.describe) : ""}`)
      + history(t)
      + p("Please tell me in writing within 10 days what you will do and when. If I don't hear back, I'll file a complaint with the agency that enforces the law.")
      + sign(name);
  }
  /** Complaint summary for DOJ, OCR or the funding agency */
  function complaintHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), L = law(caseData), d = dates(caseData);
    return p(`<strong>Complaint summary for ${esc(L ? L.agency : "[the agency]")}</strong>`)
      + `<ul><li>Filed by: ${esc(name) || "[your name]"}</li><li>Against: ${esc(t.place) || "[place]"}${t.address ? `, ${esc(t.address)}` : ""}</li>`
      + `<li>Type of place: ${t.placeKind ? esc(PLACE[t.placeKind]) : "[type]"}</li><li>Law: ${L ? `${esc(L.law)} (${esc(L.cite)})` : "[law]"}</li>`
      + `<li>What happened: ${t.need ? esc(NEED[t.need]) : "[barrier or need]"}${t.describe ? `. ${esc(t.describe)}` : ""}</li>`
      + (t.measurements ? `<li>Measurements: ${esc(t.measurements)}</li>` : "")
      + `<li>Date: ${longDate(d.start) || "[date]"}</li></ul>`
      + history(t)
      + p("What I want: the barrier removed or the change made, and the policy fixed so it doesn't happen to others.")
      + (L && L.days ? p(`Filed within ${L.days} days of ${longDate(d.start) || "[date]"} (${esc(L.rule)}).`) : "")
      + p("Photos and copies of my letters are attached.");
  }
  /** Request to a court's ADA coordinator */
  function courtHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), ci = (caseData && caseData.caseInfo) || {};
    return `${p(longDate(todayIso()))}${p(`ADA Coordinator<br>${esc(ci.court) || "[Court]"}`)}${p(`Re: Accommodation request${ci.caseNumber ? `, Case No. ${esc(ci.caseNumber)}` : ""}${name ? `, ${esc(name)}` : ""}`)}`
      + p("Dear ADA Coordinator:")
      + p(`I am a party in this case and have a disability. To take part in court proceedings I need: ${t.describe ? esc(t.describe) : "[describe the accommodation: for example, a sign language interpreter, real-time captioning, a wheelchair-accessible courtroom, breaks, or remote appearance]"}.`)
      + p("This request is made under Title II of the Americans with Disabilities Act (42 U.S.C. § 12132; 28 C.F.R. § 35.130(b)(7)). Please confirm in writing what will be provided and for which dates.")
      + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.disabilityAccess) return [];
    const t = read(caseData), L = law(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "disability-access", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    if (!t.events.some(x => x.kind === "complaint")) push("dax-complaint", `Last day for an agency complaint${t.place ? `: ${t.place}` : ""}`, d.complaintBy, `${COMPLAINT_DAYS} days (${L ? L.rule : ""})`, ["File with " + (L ? L.agency : "the agency") + "."]);
    push("dax-limit", `Time limit to sue${t.place ? `: ${t.place}` : ""}`, d.limitBy, d.cite ? `${d.years} years, borrowed from personal injury (${d.cite})` : "", ["Check how your state's limit applies to disability claims."]);
    return out;
  }

  return { PLACE, NEED, EVENT, LAWS, COMPLAINT_DAYS, read, set, addEvent, removeEvent, law, dates, warnings, requestHtml, followupHtml, complaintHtml, courtHtml, deadlineEntries };
});
