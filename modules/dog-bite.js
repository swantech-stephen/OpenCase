// Dog bite injury claim (#1060). Most states hold dog owners responsible for bites, either strictly (a dog bite
// statute) or when the owner knew the dog was dangerous, and the owner's homeowner or renter insurance usually pays.
// Keeps the incident, the dog and its owner, the animal control report and rabies status, treatment visits, costs,
// photos over time (exhibits), the claim and the time limit the user enters, and drafts a notice of claim, a demand
// letter and a small claims outline.
//
//   caseData.dogBite = { bittenOn, place, whatHappened, witnesses, victim, dogName, dogDescription, owner, ownerAddress,
//     ownerInsurer, policyNumber, claimNumber, adjuster, priorBites, animalControlOn, reportNumber, rabies, injuries,
//     visits: [{ id: V1, on, what }], medicalBills, lostWages, otherCosts (cents), lienHolder, fileBy, state,
//     noticeSentOn, demandSentOn, demandAmount (cents), responseDays, offer, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.DogBite) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DogBite = factory();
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

  const RABIES = { unknown: "Don't know yet", current: "Shots are current (proof seen)", observation: "Dog is under observation or quarantine", "not-current": "Shots not current or no proof" };
  const OBSERVATION_DAYS = 10;
  const DEFAULT_RESPONSE_DAYS = 30;
  const DATES = ["bittenOn", "animalControlOn", "fileBy", "noticeSentOn", "demandSentOn"];
  const TEXT = ["place", "whatHappened", "witnesses", "victim", "dogName", "dogDescription", "owner", "ownerAddress", "ownerInsurer", "policyNumber", "claimNumber", "adjuster", "priorBites", "reportNumber", "injuries", "lienHolder", "offer"];
  const MONEY = ["medicalBills", "lostWages", "otherCosts", "demandAmount"];
  const TAG = "dog-bite";

  function read(caseData) {
    const t = caseData && caseData.dogBite && typeof caseData.dogBite === "object" ? caseData.dogBite : {};
    const out = { rabies: RABIES[t.rabies] ? t.rabies : "unknown", state: str(t.state).toUpperCase().slice(0, 2),
      responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_RESPONSE_DAYS,
      visits: (Array.isArray(t.visits) ? t.visits : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), what: str(x.what) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.dogBite = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("rabies" in f && !RABIES[f.rabies]) return { error: `rabies is one of ${Object.keys(RABIES).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    if ("responseDays" in f) { const n = Number(f.responseDays); if (!Number.isInteger(n) || n < 1 || n > 120) return { error: "responseDays is a whole number from 1 to 120." }; t.responseDays = n; }
    for (const k of [...TEXT, ...DATES, "rabies"]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addVisit(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what the visit or treatment was." };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: `V${t.visits.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, on: date(f.on), what: str(f.what) };
    t.visits.push(x); t.visits.sort((a, b) => (a.on || "9999").localeCompare(b.on || "9999")); save(caseData, t); return { visit: x };
  }
  function removeVisit(caseData, id) { const t = read(caseData), n = t.visits.length; t.visits = t.visits.filter(x => x.id !== id); if (n === t.visits.length) return { error: `No visit ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData);
    const total = t.medicalBills + t.lostWages + t.otherCosts;
    return { total, observationEnds: t.bittenOn && (t.rabies === "observation" || t.rabies === "unknown") ? addDays(t.bittenOn, OBSERVATION_DAYS) : "",
      respondBy: t.demandSentOn ? addDays(t.demandSentOn, t.responseDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (t.rabies === "unknown" || t.rabies === "not-current") out.push("Rabies: if you don't know that the dog's shots are current, talk to a doctor or the health department right away about whether you need rabies shots. Don't wait for the claim.");
    if (!t.animalControlOn) out.push("Report the bite to animal control or the health department. The report records the dog, the owner and the rabies status, and it's often the first proof of the bite.");
    if (!t.visits.length) out.push("See a doctor even for a small bite; bites get infected easily, and the medical record is the proof of your injury.");
    out.push("Photograph the wounds the day of the bite and every few days as they heal, and any scar after.");
    if (!t.ownerInsurer) out.push("Ask the owner, in writing, for their homeowner's or renter's insurance company and policy number. That insurance usually pays dog bite claims.");
    out.push(`${t.state ? `Look up ${t.state}'s` : "Look up your state's"} dog bite rule: many states make owners responsible for any bite (a dog bite statute); others require showing the owner knew the dog was dangerous, so prior bites or complaints matter${t.priorBites ? "" : " (ask animal control and neighbors)"}.`);
    if (!t.fileBy) out.push("Find your state's time limit for injury claims and enter the last day to file. Talking to an insurer doesn't stop that clock.");
    else if (t.fileBy < addDays(today, 90) && t.fileBy >= today) out.push(`The last day to file you entered is ${t.fileBy}: less than 90 days away.`);
    else if (t.fileBy < today) out.push(`The last day to file you entered (${t.fileBy}) has passed. Check whether any exception applies.`);
    if (t.lienHolder) out.push(`${t.lienHolder} may ask to be repaid from any settlement for the medical bills it paid. Ask for its lien amount in writing before you settle.`);
    else out.push("If health insurance, Medicaid or Medicare paid your bills, they may ask to be repaid from a settlement; ask them before you settle.");
    if (A.respondBy && !t.offer && today > A.respondBy) out.push(`No answer to the demand by ${A.respondBy}: follow up with the adjuster in writing, or consider small claims if the amount fits its limit.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const when = t => (t.bittenOn ? longDate(t.bittenOn) : "[date]");
  const dog = t => `${t.dogName ? `the dog ${esc(t.dogName)}` : "your dog"}${t.dogDescription ? ` (${esc(t.dogDescription)})` : ""}`;
  function noticeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.owner) || "[owner]"}${t.ownerAddress ? `, ${esc(t.ownerAddress)}` : ""}${t.ownerInsurer ? `<br>and ${esc(t.ownerInsurer)}${t.policyNumber ? `, policy ${esc(t.policyNumber)}` : ""}` : ""}`)
      + p(`Re: Notice of claim for a dog bite on ${when(t)}${t.claimNumber ? `, claim ${esc(t.claimNumber)}` : ""}`)
      + p(`On ${when(t)}${t.place ? ` at ${esc(t.place)}` : ""}, ${esc(t.victim) || "I"} ${t.victim ? "was" : "was"} bitten by ${dog(t)}. ${esc(t.whatHappened)}`)
      + p(`I am making a claim for my injuries and losses. ${t.ownerInsurer ? "" : "Please send me the name of your homeowner's or renter's insurance company and the policy number, and give this letter to them. "}Please keep any records, photos or video about the dog and this incident.`)
      + (t.reportNumber ? p(`The bite was reported to animal control${t.animalControlOn ? ` on ${longDate(t.animalControlOn)}` : ""}, report ${esc(t.reportNumber)}.`) : "") + sign(name);
  }
  function demandHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    const items = [[t.medicalBills, "Medical bills"], [t.lostWages, "Lost pay"], [t.otherCosts, "Other costs"]].filter(([c]) => c);
    const ask = t.demandAmount || A.total;
    return p(longDate(today)) + p(`To: ${esc(t.ownerInsurer) || esc(t.owner) || "[insurer or owner]"}${t.adjuster ? `, attention ${esc(t.adjuster)}` : ""}`)
      + p(`Re: Dog bite on ${when(t)}${t.claimNumber ? `, claim ${esc(t.claimNumber)}` : ""}${t.owner ? `, your insured ${esc(t.owner)}` : ""}`)
      + p(`On ${when(t)}${t.place ? ` at ${esc(t.place)}` : ""}, ${esc(t.victim) || "I"} was bitten by ${dog(t)}. ${esc(t.whatHappened) || "[What happened.]"}`)
      + (t.witnesses ? p(`Witnesses: ${esc(t.witnesses)}.`) : "") + (t.priorBites ? p(`What is known about the dog before this: ${esc(t.priorBites)}.`) : "")
      + (t.injuries ? p(`Injuries: ${esc(t.injuries)}.`) : "")
      + (t.visits.length ? p("Treatment:") + `<ul>${t.visits.map(x => `<li>${x.on ? `${longDate(x.on)}: ` : ""}${esc(x.what)}</li>`).join("")}</ul>` : "")
      + (items.length ? p("Losses so far:") + `<ul>${items.map(([c, l]) => `<li>${l}: ${money(c)}</li>`).join("")}</ul>` : "")
      + p(`I ask for ${ask ? money(ask) : "[amount]"}${t.demandAmount && t.demandAmount > A.total ? ", which includes my pain, scarring and the time this has taken," : ""} in settlement of this claim. Please answer in writing by ${longDate(addDays(today, t.responseDays))}.`)
      + (t.docs.length ? p("Enclosed:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "") + sign(name);
  }
  function smallClaimsHtml(caseData) {
    const t = read(caseData), A = analysis(caseData);
    const li = s => `<li>${s}</li>`;
    return `<h3>Small claims outline: dog bite</h3><ol>`
      + li(`Who: ${esc(t.owner) || "[the dog's owner]"}${t.ownerAddress ? `, ${esc(t.ownerAddress)}` : ""}. Sue the owner (the insurer is not usually named).`)
      + li(`What happened: on ${when(t)}${t.place ? ` at ${esc(t.place)}` : ""}, ${dog(t)} bit ${esc(t.victim) || "me"}. ${esc(t.whatHappened)}`)
      + li(`Why the owner is responsible: ${t.state ? `${t.state}'s` : "the state's"} dog bite rule [write the statute or rule here]${t.priorBites ? `; the owner knew: ${esc(t.priorBites)}` : ""}.`)
      + li(`Proof: animal control report${t.reportNumber ? ` ${esc(t.reportNumber)}` : ""}, medical records (${t.visits.length} visit${t.visits.length === 1 ? "" : "s"}), photos over time, bills${t.witnesses ? `, witnesses (${esc(t.witnesses)})` : ""}.`)
      + li(`Amount: ${A.total ? money(A.total) : "[amount]"} in bills and lost pay${t.demandAmount > A.total ? `; asking ${money(t.demandAmount)}` : ""}. Check the small claims limit.`)
      + li(`File by: ${t.fileBy ? longDate(t.fileBy) : "[the last day to file]"}.`) + `</ol>`;
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    const base = { type: "deadline", kind: "dog-bite", servedOn: "", method: "", count: 1, done: false };
    if (A.observationEnds && t.rabies !== "current") out.push({ ...base, id: "dog-observation", title: "Check on the dog after the rabies observation period", due: A.observationEnds, rule: `${OBSERVATION_DAYS} days after the bite (the usual observation period for a dog)`, steps: ["Ask animal control or the health department whether the dog stayed healthy, and tell your doctor."] });
    if (t.fileBy) out.push({ ...base, id: "dog-file-by", title: "Last day to file the dog bite claim (as you entered it)", due: t.fileBy, rule: "The time limit you entered for your state", steps: ["File in court before this date if the claim hasn't settled."] });
    if (A.respondBy && !t.offer) out.push({ ...base, id: "dog-respond", title: `Answer due on the dog bite demand`, due: A.respondBy, rule: `${t.responseDays} days after the demand`, steps: ["Follow up with the adjuster in writing."], servedOn: t.demandSentOn });
    return out;
  }

  return { RABIES, TAG, read, set, addVisit, removeVisit, attachDocs, analysis, warnings, noticeHtml, demandHtml, smallClaimsHtml, deadlineEntries, money };
});
