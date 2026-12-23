// Pet hurt or killed in someone's care (#972): a vet, groomer, boarding kennel, daycare or trainer. Claims usually
// turn on the records, what an independent vet says, and the state's rules on damages for pets (often the vet bills
// and the pet's value; some states allow more). A state veterinary board takes complaints about vets but doesn't
// award money. Keeps the pet and the provider, a timeline, the records request, a second opinion, costs, documents
// (exhibits), and drafts a records request, a demand letter and a board complaint.
//
//   caseData.petInjury = { petName, species, breed, ageYears, provider, providerType, license, state, careOn,
//     outcome, whatHappened, timeline: [{ id: T1, on, what }], recordsAskedOn, recordsGotOn, secondVet,
//     secondOn, secondSays, vetBills, value, otherCosts (cents), demandSentOn, responseDays, answer, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.PetInjury) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PetInjury = factory();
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

  const PROVIDERS = { vet: "Veterinarian or animal hospital", groomer: "Groomer", boarding: "Boarding kennel", daycare: "Daycare or pet sitter", trainer: "Trainer", other: "Other" };
  const OUTCOMES = { injured: "Injured, still recovering", recovered: "Recovered", died: "Died" };
  const RECORDS_DAYS = 14;
  const DEFAULT_RESPONSE_DAYS = 14;
  const DATES = ["careOn", "recordsAskedOn", "recordsGotOn", "secondOn", "demandSentOn"];
  const TEXT = ["petName", "species", "breed", "provider", "license", "whatHappened", "secondVet", "secondSays", "answer"];
  const MONEY = ["vetBills", "value", "otherCosts"];
  const TAG = "pet-injury";

  function read(caseData) {
    const t = caseData && caseData.petInjury && typeof caseData.petInjury === "object" ? caseData.petInjury : {};
    const out = { providerType: PROVIDERS[t.providerType] ? t.providerType : "vet", outcome: OUTCOMES[t.outcome] ? t.outcome : "injured", state: str(t.state).toUpperCase().slice(0, 2),
      ageYears: Number.isFinite(t.ageYears) && t.ageYears >= 0 ? t.ageYears : null, responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_RESPONSE_DAYS,
      timeline: (Array.isArray(t.timeline) ? t.timeline : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), what: str(x.what) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.petInjury = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("providerType" in f && !PROVIDERS[f.providerType]) return { error: `providerType is one of ${Object.keys(PROVIDERS).join(", ")}.` };
    if ("outcome" in f && !OUTCOMES[f.outcome]) return { error: `outcome is one of ${Object.keys(OUTCOMES).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    if ("ageYears" in f) { if (str(f.ageYears) === "") t.ageYears = null; else { const n = Number(f.ageYears); if (!Number.isFinite(n) || n < 0 || n > 60) return { error: "ageYears is a number of years." }; t.ageYears = n; } }
    if ("responseDays" in f) { const n = Number(f.responseDays); if (!Number.isInteger(n) || n < 1 || n > 90) return { error: "responseDays is a whole number from 1 to 90." }; t.responseDays = n; }
    for (const k of [...TEXT, ...DATES, "providerType", "outcome"]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addEvent(caseData, f = {}) {
    if (!str(f.what)) return { error: "What happened is required." };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: `T${t.timeline.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, on: date(f.on), what: str(f.what) };
    t.timeline.push(x); t.timeline.sort((a, b) => (a.on || "9999").localeCompare(b.on || "9999")); save(caseData, t); return { event: x };
  }
  function removeEvent(caseData, id) { const t = read(caseData), n = t.timeline.length; t.timeline = t.timeline.filter(x => x.id !== id); if (n === t.timeline.length) return { error: `No event ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData);
    return { total: t.vetBills + t.value + t.otherCosts, recordsDue: t.recordsAskedOn && !t.recordsGotOn ? addDays(t.recordsAskedOn, RECORDS_DAYS) : "", respondBy: t.demandSentOn ? addDays(t.demandSentOn, t.responseDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (t.outcome === "died" && !t.secondOn) out.push("If your pet died, ask an independent vet or a state veterinary lab about a necropsy (animal autopsy) right away; it's often the strongest evidence and can't be done later.");
    if (!t.recordsAskedOn) out.push(`Ask ${t.providerType === "vet" ? "the clinic" : "the business"} in writing for the complete records${t.providerType === "vet" ? " (notes, lab results, X-rays, anesthesia and treatment logs)" : " (intake form, incident report, staff notes, camera footage)"}; most states require vets to provide them.`);
    if (A.recordsDue && today > A.recordsDue) out.push(`Records asked for on ${t.recordsAskedOn} haven't arrived: ask again in writing${t.providerType === "vet" ? " and mention you may contact the veterinary board" : ""}.`);
    if (!t.secondVet) out.push("A second vet's written opinion on what went wrong, and whether it should have, is usually what makes a claim.");
    out.push("Most states treat pets as property: damages are often limited to vet bills and the pet's value, though some allow more. Small claims is usually the practical court.");
    if (t.providerType !== "vet") out.push("Check the drop-off form for a waiver. Many states won't enforce a waiver for the business's own carelessness, but read it before you write.");
    if (t.providerType === "vet") out.push("A veterinary board complaint can lead to discipline, but it doesn't award money; you can do both.");
    if (A.respondBy && !t.answer && today > A.respondBy) out.push(`No answer by ${A.respondBy}: consider small claims.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const pet = t => `${esc(t.petName) || "[pet's name]"}${t.species || t.breed ? ` (${[t.breed, t.species].filter(Boolean).map(esc).join(" ")})` : ""}`;
  function recordsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.provider) || "[provider]"}`) + p(`Re: Records for ${pet(t)}${t.careOn ? `, care on ${longDate(t.careOn)}` : ""}`)
      + p(`Please send me complete copies of all records for ${esc(t.petName) || "my pet"}, including ${t.providerType === "vet" ? "medical notes, lab and imaging results, anesthesia and surgical logs, medications given, invoices, and the names of every staff member who treated" : "the intake and release forms, any incident report, staff notes, photos or video, and the names of staff on duty"}. Please send them within ${RECORDS_DAYS} days.`) + sign(name);
  }
  function demandHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    const items = [[t.vetBills, "Vet bills"], [t.value, t.outcome === "died" ? "Value of my pet" : "Loss in value"], [t.otherCosts, "Other costs"]].filter(([c]) => c);
    return p(longDate(today)) + p(`To: ${esc(t.provider) || "[provider]"}`) + p(`Re: Injury to ${pet(t)}${t.careOn ? ` on ${longDate(t.careOn)}` : ""}`)
      + p(`${t.outcome === "died" ? `${esc(t.petName) || "My pet"} died` : `${esc(t.petName) || "My pet"} was injured`} while in your care. ${esc(t.whatHappened) || "[What happened.]"}`)
      + (t.timeline.length ? `<ul>${t.timeline.map(x => `<li>${x.on ? `${longDate(x.on)}: ` : ""}${esc(x.what)}</li>`).join("")}</ul>` : "")
      + (t.secondSays ? p(`${esc(t.secondVet) || "Another veterinarian"} has said: “${esc(t.secondSays)}”`) : "")
      + (items.length ? p("My losses:") + `<ul>${items.map(([c, l]) => `<li>${l}: ${money(c)}</li>`).join("")}</ul>` : "")
      + p(`I ask you to pay ${A.total ? money(A.total) : "[amount]"} by ${longDate(addDays(today, t.responseDays))}. If not, I plan to file in small claims court.`)
      + (t.docs.length ? p("Enclosed:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "") + sign(name);
  }
  function boardHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), vet = t.providerType === "vet";
    return p(longDate(today)) + p(`To: ${esc(t.state) || "[state]"} ${vet ? "Veterinary Medical Board" : "Attorney General, consumer protection (or the local animal services licensing office)"}`)
      + p(`Re: Complaint about ${esc(t.provider) || "[provider]"}${t.license ? `, license ${esc(t.license)}` : ""}`)
      + p(`On ${t.careOn ? longDate(t.careOn) : "[date]"}, ${pet(t)} was in this ${esc(PROVIDERS[t.providerType].toLowerCase())}'s care. ${esc(t.whatHappened) || "[What happened.]"}`)
      + (t.timeline.length ? `<ol>${t.timeline.map(x => `<li>${x.on ? `${longDate(x.on)}: ` : ""}${esc(x.what)}</li>`).join("")}</ol>` : "")
      + p(`I ask the ${vet ? "board" : "office"} to review this care.`) + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.recordsDue) out.push({ id: "vet-records", type: "deadline", kind: "pet-injury", title: "Follow up on your pet's records", due: A.recordsDue, rule: `${RECORDS_DAYS} days after asking`, steps: ["Ask again in writing and keep a copy."], servedOn: t.recordsAskedOn, method: "", count: 1, done: false });
    if (A.respondBy && !t.answer) out.push({ id: "vet-respond", type: "deadline", kind: "pet-injury", title: `Answer due from ${t.provider || "the provider"}`, due: A.respondBy, rule: `${t.responseDays} days after the demand`, steps: ["If no answer, consider small claims."], servedOn: t.demandSentOn, method: "", count: 1, done: false });
    return out;
  }

  return { PROVIDERS, OUTCOMES, TAG, read, set, addEvent, removeEvent, attachDocs, analysis, warnings, recordsHtml, demandHtml, boardHtml, deadlineEntries, money };
});
