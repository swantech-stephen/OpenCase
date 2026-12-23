// Bed bugs in a rental or hotel (#1063). In an apartment, treating bed bugs is usually the landlord's job under the
// warranty of habitability and, in some cities and states, specific bed bug laws; a hotel stay with bites can be a
// refund or injury claim. Keeps the place, when bugs were found, the notice, inspections and treatments, bites and
// medical costs, property thrown away or cleaned, and rent or room charges; flags an unanswered notice, treatment not
// by a professional and repeat infestations; drafts a notice demanding treatment, a demand for reimbursement and a
// complaint to the health or housing department.
//
//   caseData.bedBugs = { place: rental|hotel, where, owner, unit, foundOn, stayFrom, stayTo, noticeOn, noticeHow,
//     answerDays, treatments: [{ id: T1, on, company, professional, result, followUpOn }], bites, medicalCost,
//     items: [{ id: P1, what, action: thrown|cleaned, cost }], charges (cents), city, state, complaintOn, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.BedBugs) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BedBugs = factory();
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
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(String(y.id).slice(1)) || 0), 0) + 1}`;

  const PLACES = { rental: "Apartment or rental home", hotel: "Hotel, motel or short-term rental" };
  const HOW = { letter: "Letter", email: "Email", portal: "Tenant portal", text: "Text", "in-person": "In person or phone", desk: "Front desk" };
  const RESULTS = { pending: "Waiting to see", cleared: "Cleared", returned: "Came back", partial: "Still some" };
  const ACTIONS = { thrown: "Thrown away", cleaned: "Cleaned or treated" };
  const DEFAULT_ANSWER_DAYS = 7;
  const DATES = ["foundOn", "stayFrom", "stayTo", "noticeOn", "complaintOn"];
  const TEXT = ["where", "owner", "unit", "bites", "city"];
  const TAG = "bed-bugs";

  function read(caseData) {
    const t = caseData && caseData.bedBugs && typeof caseData.bedBugs === "object" ? caseData.bedBugs : {};
    const out = { place: PLACES[t.place] ? t.place : "rental", noticeHow: HOW[t.noticeHow] ? t.noticeHow : "letter", state: str(t.state).toUpperCase().slice(0, 2),
      answerDays: Number.isInteger(t.answerDays) && t.answerDays > 0 ? t.answerDays : DEFAULT_ANSWER_DAYS, medicalCost: stored(t.medicalCost), charges: stored(t.charges),
      treatments: (Array.isArray(t.treatments) ? t.treatments : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), company: str(x.company), professional: x.professional !== false, result: RESULTS[x.result] ? x.result : "pending", followUpOn: date(x.followUpOn) })),
      items: (Array.isArray(t.items) ? t.items : []).filter(x => x && x.id).map(x => ({ id: str(x.id), what: str(x.what), action: ACTIONS[x.action] ? x.action : "thrown", cost: stored(x.cost) })),
      docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.bedBugs = t; return t; };
  const badDate = (f, keys) => keys.find(k => k in f && str(f[k]) && !ISO.test(str(f[k])));

  function set(caseData, f = {}) {
    const t = read(caseData), bd = badDate(f, DATES); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    if ("place" in f && !PLACES[f.place]) return { error: `place is one of ${Object.keys(PLACES).join(", ")}.` };
    if ("noticeHow" in f && !HOW[f.noticeHow]) return { error: `noticeHow is one of ${Object.keys(HOW).join(", ")}.` };
    if ("answerDays" in f) { const n = Number(f.answerDays); if (!Number.isInteger(n) || n < 1 || n > 60) return { error: "answerDays is a whole number from 1 to 60." }; t.answerDays = n; }
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const k of [...TEXT, ...DATES, "place", "noticeHow"]) if (k in f) t[k] = str(f[k]);
    for (const k of ["medicalCost", "charges"]) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addTreatment(caseData, f = {}) {
    const bd = badDate(f, ["on", "followUpOn"]); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    if (!str(f.on) && !str(f.company)) return { error: "Enter the date or who did the inspection or treatment." };
    if (f.result && !RESULTS[f.result]) return { error: `result is one of ${Object.keys(RESULTS).join(", ")}.` };
    const t = read(caseData), x = { id: nextId(t.treatments, "T"), on: date(f.on), company: str(f.company), professional: f.professional !== false && f.professional !== "false", result: f.result || "pending", followUpOn: date(f.followUpOn) };
    t.treatments.push(x); t.treatments.sort((a, b) => (a.on || "9999").localeCompare(b.on || "9999")); save(caseData, t); return { treatment: x };
  }
  function updateTreatment(caseData, id, f = {}) {
    const t = read(caseData), x = t.treatments.find(y => y.id === id); if (!x) return { error: `No treatment ${id}.` };
    if (f.result && !RESULTS[f.result]) return { error: `result is one of ${Object.keys(RESULTS).join(", ")}.` };
    if (badDate(f, ["on", "followUpOn"])) return { error: "Dates should be YYYY-MM-DD." };
    for (const k of ["on", "followUpOn"]) if (k in f) x[k] = date(f[k]); if ("result" in f) x.result = f.result; if ("company" in f) x.company = str(f.company); if ("professional" in f) x.professional = !!f.professional;
    save(caseData, t); return { treatment: x };
  }
  function addItem(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what was thrown away or cleaned." };
    if (f.action && !ACTIONS[f.action]) return { error: `action is one of ${Object.keys(ACTIONS).join(", ")}.` };
    const t = read(caseData), x = { id: nextId(t.items, "P"), what: str(f.what), action: f.action || "thrown", cost: dollars(f.cost) };
    t.items.push(x); save(caseData, t); return { item: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.treatments.length + t.items.length;
    t.treatments = t.treatments.filter(x => x.id !== id); t.items = t.items.filter(x => x.id !== id);
    if (n === t.treatments.length + t.items.length) return { error: `No entry ${id}.` }; save(caseData, t); return { removed: id };
  }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData);
    const property = t.items.reduce((s, x) => s + x.cost, 0);
    const afterNotice = t.noticeOn ? t.treatments.filter(x => x.on && x.on >= t.noticeOn) : t.treatments;
    const returned = t.treatments.filter(x => x.result === "returned" || x.result === "partial").length;
    return { property, total: property + t.medicalCost + (t.place === "hotel" ? t.charges : 0), answerBy: t.noticeOn ? addDays(t.noticeOn, t.answerDays) : "",
      treatedAfterNotice: afterNotice.length > 0, notProfessional: t.treatments.filter(x => !x.professional).length, repeat: returned > 0 || t.treatments.length >= 3 };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [], hotel = t.place === "hotel";
    if (!t.noticeOn) out.push(hotel ? "Tell the front desk or manager right away, ask for a written incident report, and photograph the bugs, the bedding and any bites." : "Tell your landlord in writing (letter or email) and keep a copy. Written notice starts the clock and is the proof you'll need.");
    else if (!hotel && A.answerBy && today > A.answerBy && !A.treatedAfterNotice) out.push(`No inspection or treatment since your notice of ${t.noticeOn} (more than ${t.answerDays} days). Send a second written notice and consider a complaint to the health or housing department.`);
    if (A.notProfessional) out.push("A treatment wasn't done by a licensed pest control company. Bed bugs rarely go away with sprays alone; many local laws require professional treatment. Ask for it in writing.");
    if (A.repeat) out.push("The bugs came back or needed repeated treatment. Keep each treatment report; repeat infestations can mean the building (other units) needs treating too.");
    if (!hotel) out.push(`${t.city || t.state ? `Look up ${[t.city, t.state].filter(Boolean).join(", ")}'s` : "Look up your city's and state's"} bed bug and housing code rules: some require the landlord to inspect within a set number of days, use professional treatment and disclose past infestations.`);
    if (!hotel) out.push("Don't stop paying rent or move out without checking your local rules first; withholding rent the wrong way can lead to eviction.");
    if (hotel) out.push("To avoid bringing bugs home: keep luggage off the floor and bed, seal clothes in plastic bags, and wash and dry them on high heat. Keep receipts for laundry and anything you throw away.");
    if (t.bites && !t.medicalCost) out.push("If bites are infected, very itchy or spread, see a doctor and keep the record and bills.");
    if (t.items.length) out.push(`Property thrown away or cleaned: ${money(A.property)}. Keep photos and receipts, and note what each item cost and how old it was.`);
    out.push("Keep photos with dates, any bug samples sealed in tape or a bag, the notice, and every treatment report.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const placeLine = t => t.place === "hotel" ? `${esc(t.where) || "[hotel]"}${t.unit ? `, room ${esc(t.unit)}` : ""}${t.stayFrom ? `, stay ${longDate(t.stayFrom)}${t.stayTo ? ` to ${longDate(t.stayTo)}` : ""}` : ""}` : `${esc(t.where) || "[address]"}${t.unit ? `, unit ${esc(t.unit)}` : ""}`;
  function noticeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.owner) || (t.place === "hotel" ? "[hotel manager]" : "[landlord or property manager]")}`) + p(`Re: Bed bugs at ${placeLine(t)}`)
      + p(`I found bed bugs ${t.foundOn ? `on ${longDate(t.foundOn)}` : "recently"}${t.bites ? `, and I have been bitten (${esc(t.bites)})` : ""}. I have photos${t.docs.length ? ", which are enclosed" : ""}.`)
      + (t.place === "hotel"
        ? p("Please give me a written incident report, inspect the room, and refund the charges for the stay. Please also tell me in writing what you will do to treat the room.")
        : p(`Please have a licensed pest control company inspect ${t.unit ? "my unit and the units next to it" : "the home"} and treat it as soon as possible, and tell me in writing within ${t.answerDays} days when the inspection is scheduled and how I should prepare. Please also tell me whether there have been bed bugs in the building before.`))
      + (t.treatments.length ? p(`Treatments so far: ${t.treatments.map(x => `${x.on || "[date]"}${x.company ? ` by ${esc(x.company)}` : ""}${x.professional ? "" : " (not professional)"}, ${RESULTS[x.result].toLowerCase()}`).join("; ")}.`) : "")
      + sign(name);
  }
  function reimbursementHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    const lines = [...t.items.filter(x => x.cost).map(x => [`${x.what} (${ACTIONS[x.action].toLowerCase()})`, x.cost]), ...(t.medicalCost ? [["Medical care for bites", t.medicalCost]] : []), ...(t.place === "hotel" && t.charges ? [["Room charges", t.charges]] : [])];
    return p(longDate(today)) + p(`To: ${esc(t.owner) || "[landlord or hotel]"}`) + p(`Re: Reimbursement for bed bug losses, ${placeLine(t)}`)
      + p(`As I told you${t.noticeOn ? ` on ${longDate(t.noticeOn)}` : ""}, there were bed bugs at ${placeLine(t)}. Because of them I had these costs:`)
      + `<ul>${lines.map(([l, c]) => `<li>${esc(l)}: ${money(c)}</li>`).join("") || "<li>[costs]</li>"}</ul>`
      + p(`I ask you to pay ${A.total ? money(A.total) : "[total]"} by ${longDate(addDays(today, 14))}.${t.place === "rental" ? " You may also credit it against my rent if you confirm that in writing." : ""}`)
      + (t.docs.length ? p("Enclosed:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "") + sign(name);
  }
  function complaintHtml(caseData) {
    const t = read(caseData), A = analysis(caseData);
    return `<h3>Complaint to the ${t.place === "hotel" ? "health department" : "housing or code enforcement department"}: bed bugs</h3>`
      + p(`Place: ${placeLine(t)}${t.city ? `, ${esc(t.city)}` : ""}. ${t.place === "hotel" ? "Operator" : "Owner or manager"}: ${esc(t.owner) || "[name]"}.`)
      + p(`Bed bugs found ${t.foundOn ? longDate(t.foundOn) : "[date]"}. ${t.noticeOn ? `I gave notice on ${longDate(t.noticeOn)} (${HOW[t.noticeHow].toLowerCase()}).` : "[When and how you told them.]"}`)
      + p(t.treatments.length ? `Since then: ${t.treatments.map(x => `${x.on || "[date]"} ${x.company ? esc(x.company) : "treatment"}${x.professional ? "" : " (not a licensed company)"}: ${RESULTS[x.result].toLowerCase()}`).join("; ")}.` : "No inspection or treatment has been done.")
      + (A.repeat ? p("The infestation has come back or continued after treatment.") : "")
      + p("<strong>What I'm asking:</strong> an inspection and an order to treat the unit (and nearby units) with professional pest control.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    const base = { type: "deadline", kind: "bed-bugs", servedOn: "", method: "", count: 1, done: false };
    if (t.place === "rental" && A.answerBy && !A.treatedAfterNotice) out.push({ ...base, id: "bb-answer", title: "Landlord's answer to the bed bug notice", due: A.answerBy, rule: `${t.answerDays} days after your notice (the time you asked for)`, steps: ["If there's no answer, send a second notice and contact the health or housing department."], servedOn: t.noticeOn });
    for (const x of t.treatments) if (x.followUpOn && x.followUpOn >= today) out.push({ ...base, id: `bb-follow-${x.id}`, title: `Bed bug follow-up treatment${x.company ? ` (${x.company})` : ""}`, due: x.followUpOn, rule: "Follow-up date from the treatment report", steps: ["Prepare the unit as the company asks; note whether bugs are still there."] });
    return out;
  }

  return { PLACES, HOW, RESULTS, ACTIONS, TAG, read, set, addTreatment, updateTreatment, addItem, remove, attachDocs, analysis, warnings, noticeHtml, reimbursementHtml, complaintHtml, deadlineEntries, money };
});
