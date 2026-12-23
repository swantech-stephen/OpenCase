// Fair housing (#844). A renter or buyer treated differently because of a protected trait, or refused a reasonable
// accommodation or modification for a disability. Keeps the provider, the acts and their dates, the protected basis,
// accommodation requests and answers, and the complaint windows; drafts an accommodation request, a follow-up,
// a HUD complaint outline and a retaliation note. Kept as:
//
//   caseData.fairHousing = { provider, address, kind: rent|buy|loan|insurance|other, bases: [..], otherBasis,
//     summary, lastActOn, hudOn, stateAgencyOn, retaliationOn, retaliationNote,
//     events: [{ id, date, note, witness }],
//     accommodations: [{ id, type: accommodation|modification, what, need, askedOn, answer: pending|granted|denied|partial, answeredOn }] }
//
// Pure logic with no DOM code, shared by the browser (window.FairHousing) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FairHousing = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);

  // 42 U.S.C. § 3604; sex includes sexual orientation and gender identity under HUD's reading (2021 memorandum)
  const BASES = { race: "Race", color: "Color", religion: "Religion", sex: "Sex (including sexual orientation and gender identity)",
    "national-origin": "National origin", disability: "Disability", "familial-status": "Familial status (children under 18, pregnancy)" };
  const KINDS = { rent: "Renting", buy: "Buying", loan: "Mortgage or loan", insurance: "Homeowner's or renter's insurance", other: "Other housing" };
  const TYPES = { accommodation: "Reasonable accommodation (a change in a rule or policy)", modification: "Reasonable modification (a physical change)" };
  const ANSWERS = { pending: "No answer yet", granted: "Granted", denied: "Denied", partial: "Partly granted or offered something else" };
  const TEXT = ["provider", "address", "otherBasis", "summary", "retaliationNote"];
  const DATES = ["lastActOn", "hudOn", "stateAgencyOn", "retaliationOn"];
  const HUD_YEARS = 1;      // 42 U.S.C. § 3610(a)(1)(A)(i)
  const SUIT_YEARS = 2;     // 42 U.S.C. § 3613(a)(1)(A)
  const FOLLOW_UP_DAYS = 10; // no fixed rule; providers must answer promptly. A reminder, not a deadline.

  function read(caseData) {
    const t = caseData && caseData.fairHousing && typeof caseData.fairHousing === "object" ? caseData.fairHousing : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "", bases: Array.isArray(t.bases) ? t.bases.filter(b => BASES[b]) : [],
      events: (Array.isArray(t.events) ? t.events : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), date: ISO.test(str(x.date)) ? str(x.date) : "", note: str(x.note), witness: str(x.witness) })).sort((a, b) => a.date.localeCompare(b.date)),
      accommodations: (Array.isArray(t.accommodations) ? t.accommodations : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), type: TYPES[x.type] ? x.type : "accommodation", what: str(x.what), need: str(x.need),
        askedOn: ISO.test(str(x.askedOn)) ? str(x.askedOn) : "", answer: ANSWERS[x.answer] ? x.answer : "pending", answeredOn: ISO.test(str(x.answeredOn)) ? str(x.answeredOn) : "" })) };
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const store = c => { if (!c.fairHousing || typeof c.fairHousing !== "object") c.fairHousing = {}; return c.fairHousing; };
  function set(caseData, f = {}) {
    if (f.kind && !KINDS[f.kind]) return { error: `Kind is one of: ${Object.keys(KINDS).join(", ")}.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if (f.bases !== undefined) { const bad = [].concat(f.bases).filter(b => !BASES[b]); if (bad.length) return { error: `Basis is one of: ${Object.keys(BASES).join(", ")}.` }; }
    const t = store(caseData);
    for (const k of TEXT.concat(DATES, ["kind"])) if (f[k] !== undefined) t[k] = str(f[k]);
    if (f.bases !== undefined) t.bases = [...new Set([].concat(f.bases))];
    return { record: read(caseData) };
  }
  function toggleBasis(caseData, basis) {
    if (!BASES[basis]) return { error: "No such basis." };
    const t = store(caseData), b = Array.isArray(t.bases) ? t.bases : [];
    t.bases = b.includes(basis) ? b.filter(x => x !== basis) : b.concat(basis);
    return { bases: t.bases };
  }
  function addEvent(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Date should be YYYY-MM-DD." };
    if (!str(f.note)) return { error: "Say what happened." };
    const t = store(caseData); if (!Array.isArray(t.events)) t.events = [];
    const e = { id: id(), date: str(f.date), note: str(f.note), witness: str(f.witness) };
    t.events.push(e);
    return { event: e };
  }
  function removeEvent(caseData, eid) {
    const t = store(caseData), n = (t.events || []).length;
    t.events = (t.events || []).filter(x => x && x.id !== eid);
    return t.events.length < n ? { ok: true } : { error: "No such event." };
  }
  function addAccommodation(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what you asked for." };
    if (f.type && !TYPES[f.type]) return { error: `Type is one of: ${Object.keys(TYPES).join(", ")}.` };
    if (f.answer && !ANSWERS[f.answer]) return { error: `Answer is one of: ${Object.keys(ANSWERS).join(", ")}.` };
    for (const k of ["askedOn", "answeredOn"]) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData); if (!Array.isArray(t.accommodations)) t.accommodations = [];
    const a = { id: id(), type: f.type || "accommodation", what: str(f.what), need: str(f.need), askedOn: str(f.askedOn), answer: f.answer || "pending", answeredOn: str(f.answeredOn) };
    t.accommodations.push(a);
    return { accommodation: a };
  }
  function updateAccommodation(caseData, aid, f = {}) {
    const a = (store(caseData).accommodations || []).find(x => x && x.id === aid);
    if (!a) return { error: "No such request." };
    if (f.answer && !ANSWERS[f.answer]) return { error: `Answer is one of: ${Object.keys(ANSWERS).join(", ")}.` };
    for (const k of ["askedOn", "answeredOn"]) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["what", "need", "askedOn", "answer", "answeredOn"]) if (f[k] !== undefined) a[k] = str(f[k]);
    return { accommodation: a };
  }
  function removeAccommodation(caseData, aid) {
    const t = store(caseData), n = (t.accommodations || []).length;
    t.accommodations = (t.accommodations || []).filter(x => x && x.id !== aid);
    return t.accommodations.length < n ? { ok: true } : { error: "No such request." };
  }

  // The latest act counts: the last event, a denial, retaliation or the date the user entered
  function lastAct(caseData) {
    const t = read(caseData);
    return [t.lastActOn, t.retaliationOn, ...t.events.map(e => e.date), ...t.accommodations.filter(a => a.answer === "denied" || a.answer === "partial").map(a => a.answeredOn)]
      .filter(d => ISO.test(d)).sort().pop() || "";
  }
  function dates(caseData) {
    const t = read(caseData), last = lastAct(caseData);
    return { lastAct: last, hudBy: last ? addYears(last, HUD_YEARS) : "", suitBy: last ? addYears(last, SUIT_YEARS) : "",
      followUps: t.accommodations.filter(a => a.answer === "pending" && a.askedOn).map(a => ({ id: a.id, what: a.what, by: addDays(a.askedOn, FOLLOW_UP_DAYS) })) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), w = [];
    if (!t.bases.length && !t.otherBasis) w.push("Pick the protected trait the treatment was about. Fair housing law covers race, color, religion, sex, national origin, disability and familial status; many states and cities add more (source of income, age, marital status, military status). Put those under Other.");
    if (d.hudBy && !t.hudOn) {
      const left = Math.round((ms(d.hudBy) - ms(today)) / 86400000);
      w.push(left < 0 ? `The 1-year HUD window counted from ${longDate(d.lastAct)} has passed. A lawsuit can still be possible within 2 years (until ${longDate(d.suitBy)}), and a state or local agency may have its own window.`
        : `A HUD complaint is due within 1 year of the last act: by ${longDate(d.hudBy)}${left <= 60 ? ` (${left} days left)` : ""}. Filing is free, online at hud.gov/fairhousing or by phone at 1-800-669-9777.`);
    }
    if (t.accommodations.some(a => a.answer === "denied")) w.push("A denied reasonable accommodation can itself be a violation (42 U.S.C. § 3604(f)(3)(B)). Keep the written request, the denial and any reason given. The provider may ask for reliable proof of the disability-related need when it is not obvious, but not for a diagnosis or medical records.");
    if (d.followUps.some(f => f.by <= today)) w.push("A request has no answer after 10 days. Providers must answer promptly; a long delay can count as a denial. Send the follow-up and keep a copy.");
    if (t.accommodations.some(a => !a.askedOn)) w.push("Put the date on each request. Requests in writing, dated, are much easier to prove.");
    if (t.retaliationOn) w.push("Retaliation for asserting fair housing rights is its own violation (42 U.S.C. § 3617): a rent increase, a notice to leave, threats or lost services soon after a complaint or request. Write down the dates side by side.");
    if (t.events.length && !t.events.some(e => e.witness)) w.push("Note any witness for each event, and save ads, texts, emails and voicemails. Fair housing groups sometimes send testers to compare how others are treated.");
    w.push("State and local fair housing agencies can have different windows and more protected traits. A local fair housing organization can often help for free.");
    return w;
  }

  const sig = name => `<p>Sincerely,</p><p style="margin-top:36px;">${esc(name) || "____________________"}</p>`;
  function accommodationRequestHtml(caseData, aid, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), a = t.accommodations.find(x => x.id === aid) || t.accommodations[t.accommodations.length - 1] || { type: "accommodation", what: "", need: "" };
    const word = a.type === "modification" ? "reasonable modification" : "reasonable accommodation";
    return `<p>${esc(longDate(today))}</p><p>${esc(t.provider) || "[Housing provider]"}${t.address ? `<br>Re: ${esc(t.address)}` : ""}</p>
<p><strong>Request for a ${word}</strong></p>
<p>I have a disability, and I am asking for a ${word} under the Fair Housing Act (42 U.S.C. § 3604(f)${a.type === "modification" ? "(3)(A)" : "(3)(B)"}).</p>
<p>What I am asking for: ${esc(a.what) || "[describe the change]"}</p>
<p>Why I need it: ${esc(a.need) || "[how it relates to the disability; you don't need to name the diagnosis]"}</p>
<p>If you need reliable information that I have a disability and need this change, please tell me what you need. Please answer in writing within 10 days. If you can't grant this, please tell me why and what you can offer instead so we can talk about it.</p>${sig(name)}`;
  }
  function followUpHtml(caseData, aid, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), a = t.accommodations.find(x => x.id === aid) || t.accommodations.find(x => x.answer === "pending") || {};
    return `<p>${esc(longDate(today))}</p><p>${esc(t.provider) || "[Housing provider]"}${t.address ? `<br>Re: ${esc(t.address)}` : ""}</p>
<p><strong>Follow-up: request for a reasonable ${a.type === "modification" ? "modification" : "accommodation"}</strong></p>
<p>On ${esc(longDate(a.askedOn)) || "[date]"} I asked for: ${esc(a.what) || "[request]"}. I have not received an answer.</p>
<p>Housing providers must respond to these requests promptly, and an unreasonable delay can be treated as a denial. Please answer in writing within 7 days.</p>${sig(name)}`;
  }
  function hudOutlineHtml(caseData) {
    const t = read(caseData), d = dates(caseData);
    const li = a => `<li>${a}</li>`;
    return `<h2 style="text-align:center;">Housing discrimination complaint: outline</h2>
<p><strong>Who:</strong> ${esc(t.provider) || "[landlord, manager, seller, lender or insurer]"}${t.address ? `, ${esc(t.address)}` : ""}</p>
<p><strong>What kind of housing:</strong> ${esc(KINDS[t.kind] || "[renting, buying, loan, insurance]")}</p>
<p><strong>Protected basis:</strong> ${esc(t.bases.map(b => BASES[b]).concat(t.otherBasis ? [t.otherBasis] : []).join("; ")) || "[basis]"}</p>
<p><strong>What happened:</strong> ${esc(t.summary) || "[short summary]"}</p>
<h3>Timeline</h3><ol>${t.events.map(e => li(`${esc(longDate(e.date))}: ${esc(e.note)}${e.witness ? ` (witness: ${esc(e.witness)})` : ""}`)).join("") || li("[date]: [what happened]")}</ol>
${t.accommodations.length ? `<h3>Accommodation and modification requests</h3><ol>${t.accommodations.map(a => li(`${esc(a.what)}: asked ${esc(longDate(a.askedOn) || "[date]")}; ${esc(ANSWERS[a.answer])}${a.answeredOn ? ` on ${esc(longDate(a.answeredOn))}` : ""}`)).join("")}</ol>` : ""}
${t.retaliationOn ? `<h3>Retaliation</h3><p>${esc(longDate(t.retaliationOn))}: ${esc(t.retaliationNote) || "[what happened]"}</p>` : ""}
<p><strong>Last act:</strong> ${esc(longDate(d.lastAct)) || "[date]"}. HUD complaint by ${esc(longDate(d.hudBy)) || "[1 year after]"}; lawsuit by ${esc(longDate(d.suitBy)) || "[2 years after]"}.</p>
<p><strong>Evidence to attach:</strong> ads, texts, emails, letters, the lease or application, photos, names of witnesses.</p>
<p style="font-size:10pt;">Information, not legal advice.</p>`;
  }
  function retaliationNoteHtml(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const before = t.events.filter(e => !t.retaliationOn || e.date <= t.retaliationOn).concat(t.accommodations.filter(a => a.askedOn && (!t.retaliationOn || a.askedOn <= t.retaliationOn)).map(a => ({ date: a.askedOn, note: `Asked for: ${a.what}` })))
      .concat(t.hudOn && (!t.retaliationOn || t.hudOn <= t.retaliationOn) ? [{ date: t.hudOn, note: "Filed a HUD complaint" }] : []).sort((a, b) => a.date.localeCompare(b.date));
    return `<h2 style="text-align:center;">Retaliation: dates side by side</h2><p>Prepared ${esc(longDate(today))}.</p>
<h3>What I did first</h3><ul>${before.map(e => `<li>${esc(longDate(e.date))}: ${esc(e.note)}</li>`).join("") || "<li>[request or complaint, and the date]</li>"}</ul>
<h3>What happened after</h3><p>${esc(longDate(t.retaliationOn)) || "[date]"}: ${esc(t.retaliationNote) || "[rent increase, notice, threat, lost service]"}</p>
<p>Under 42 U.S.C. § 3617 it is unlawful to coerce, intimidate, threaten or interfere with a person for exercising fair housing rights.</p>
<p style="font-size:10pt;">Information, not legal advice.</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "fair-housing", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
    if (!t.hudOn) push("fh-hud", "HUD fair housing complaint window ends", d.hudBy, "42 U.S.C. § 3610(a)(1)(A)(i): 1 year from the last act");
    push("fh-suit", "Fair Housing Act lawsuit window ends", d.suitBy, "42 U.S.C. § 3613(a)(1)(A): 2 years from the last act");
    d.followUps.forEach(f => push(`fh-acc-${f.id}`, `Follow up on accommodation request: ${f.what}`, f.by, "No answer after 10 days (a reminder, not a rule)"));
    return out;
  }

  return { BASES, KINDS, TYPES, ANSWERS, read, set, toggleBasis, addEvent, removeEvent, addAccommodation, updateAccommodation, removeAccommodation, lastAct, dates, warnings, accommodationRequestHtml, followUpHtml, hudOutlineHtml, retaliationNoteHtml, deadlineEntries };
});
