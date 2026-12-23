// Neighbor dispute (#829): a fallen tree, a fence over the line, water draining onto the yard, noise, animals. This
// keeps the problem, the neighbor, the property line evidence, a dated incident log (for ongoing problems) and the
// damage with estimates; lists points to check for the kind of problem; computes the time limit for property damage
// from Limitations; and drafts a calm first letter, a demand, a request for mediation and a small claims outline.
// Kept as:
//
//   caseData.neighborDispute = { state, kind, neighbor, neighborAddress, startedOn, damageOn, description,
//     survey: yes|no|ordered, hoa: yes|no, ordinance, letterSentOn, demandSentOn, replyDays, mediationOn, filedOn,
//     incidents: [{ id, on, time, what, proof }], damages: [{ id, label, amount (cents), source }] }
//
// Pure logic with no DOM code, shared by the browser (window.NeighborDispute) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NeighborDispute = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const lim = () => (typeof module === "object" && module.exports ? require("./limitations") : self.Limitations);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const arr = v => (Array.isArray(v) ? v : []);

  const STATES = { GA: "Georgia", FL: "Florida", AL: "Alabama", SC: "South Carolina", TN: "Tennessee", CA: "California", NC: "North Carolina", VA: "Virginia", TX: "Texas", US: "Another state" };
  // Points to check for each kind of problem; ongoing kinds get an incident log prompt.
  const KINDS = {
    tree: { label: "A tree or branches", ongoing: false, check: [
      "Was the tree dead, diseased or leaning before it fell, and did the neighbor know? Photos from before help; a storm hitting a healthy tree is often nobody's fault.",
      "Whose land is the trunk on? Branches over the line can usually be trimmed back to the line at your own cost, without killing the tree.",
      "Tell your homeowner's insurer; it may pay and go after the neighbor itself."] },
    fence: { label: "A fence or wall", ongoing: false, check: [
      "Where is the line? A survey by a licensed surveyor settles it; the plat and deed are a start.",
      "Some cities need a permit for fences and set height limits; check the code.",
      "A shared boundary fence may have cost-sharing rules in your state."] },
    water: { label: "Water or drainage", ongoing: true, check: [
      "Log each time it happens (date, rain, photos or video of the water's path).",
      "Did something change on the neighbor's land (grading, a new driveway, gutters, a pool) before it started?",
      "The county or city stormwater office may inspect for code violations."] },
    noise: { label: "Noise", ongoing: true, check: [
      "Log each time with the time it started and ended; a phone decibel reading and video help.",
      "Check the local noise ordinance's quiet hours; police or code enforcement reports are proof.",
      "A nuisance must be unreasonable and substantial; a pattern counts more than one night."] },
    animal: { label: "Animals", ongoing: true, check: [
      "Log each incident; animal control reports are proof.",
      "Check leash and barking ordinances; a bite may be covered by the owner's insurance."] },
    encroachment: { label: "Something built over the line", ongoing: false, check: [
      "Get a survey before anything else.",
      "Long, open use of land can create rights (adverse possession, prescriptive easement); don't wait."] },
    other: { label: "Something else", ongoing: false, check: ["Write down what happened, when, and what it cost or how it affects you."] }
  };
  const TEXT = ["neighbor", "neighborAddress", "description", "ordinance"];
  const DATES = ["startedOn", "damageOn", "letterSentOn", "demandSentOn", "mediationOn", "filedOn"];

  function read(caseData) {
    const t = caseData && caseData.neighborDispute && typeof caseData.neighborDispute === "object" ? caseData.neighborDispute : {};
    const out = { state: STATES[t.state] ? t.state : "", kind: KINDS[t.kind] ? t.kind : "",
      survey: ["yes", "no", "ordered"].includes(t.survey) ? t.survey : "", hoa: ["yes", "no"].includes(t.hoa) ? t.hoa : "",
      replyDays: Number(t.replyDays) || 14, incidents: arr(t.incidents), damages: arr(t.damages) };
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  function store(caseData) {
    if (!caseData.neighborDispute || typeof caseData.neighborDispute !== "object") caseData.neighborDispute = {};
    const t = caseData.neighborDispute; t.incidents = arr(t.incidents); t.damages = arr(t.damages);
    return t;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (f.kind && !KINDS[f.kind]) return { error: `Kind is one of: ${Object.keys(KINDS).join(", ")}.` };
    if (f.survey && !["yes", "no", "ordered"].includes(f.survey)) return { error: "Survey: yes, no or ordered." };
    if (f.hoa && !["yes", "no"].includes(f.hoa)) return { error: "HOA: yes or no." };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    let days;
    if (f.replyDays !== undefined && f.replyDays !== "") { days = Number(f.replyDays); if (!Number.isInteger(days) || days < 1 || days > 90) return { error: "Days to reply should be 1 to 90." }; }
    const t = store(caseData);
    for (const k of TEXT.concat(DATES, ["state", "kind", "survey", "hoa"])) if (f[k] !== undefined) t[k] = str(f[k]);
    if (days) t.replyDays = days;
    return { dispute: read(caseData) };
  }
  function addIncident(caseData, f = {}) {
    if (!ISO.test(str(f.on))) return { error: "Incident date should be YYYY-MM-DD." };
    if (!str(f.what)) return { error: "Say what happened." };
    const t = store(caseData), x = { id: nextId(t.incidents, "I"), on: str(f.on), time: str(f.time), what: str(f.what), proof: str(f.proof) };
    t.incidents.push(x); t.incidents.sort((a, b) => (a.on + a.time).localeCompare(b.on + b.time));
    return { incident: x };
  }
  function addDamage(caseData, f = {}) {
    if (!str(f.label)) return { error: "Name the damage (for example Roof repair)." };
    const amount = cents(f.amount);
    if (Number.isNaN(amount) || amount <= 0) return { error: "Amount should be a number above 0." };
    const t = store(caseData), x = { id: nextId(t.damages, "D"), label: str(f.label), amount, source: str(f.source) };
    t.damages.push(x);
    return { damage: x };
  }
  function remove(caseData, list, id) {
    if (!["incidents", "damages"].includes(list)) return false;
    const t = store(caseData), before = t[list].length;
    t[list] = t[list].filter(x => x.id !== id);
    return t[list].length !== before;
  }

  const total = caseData => read(caseData).damages.reduce((n, d) => n + d.amount, 0);
  // Time limit for property damage, counted from the damage date (or when the problem started)
  function limit(caseData) {
    const t = read(caseData), from = t.damageOn || t.startedOn, L = lim(), rule = L && L.LIMITS[t.state] && L.LIMITS[t.state]["property-damage"];
    if (!from || !rule) return { by: "", years: 0, cite: "", from };
    return { by: L.addYears(from, rule.years), years: rule.years, cite: rule.cite, from };
  }
  function dates(caseData) {
    const t = read(caseData);
    return { replyBy: t.demandSentOn ? addDays(t.demandSentOn, t.replyDays) : "", limitBy: limit(caseData).by };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), k = KINDS[t.kind], l = limit(caseData), d = dates(caseData), out = [];
    if (!t.kind) out.push("Pick what the problem is.");
    if (!t.state) out.push("Pick the state; the time limit depends on it.");
    if (k) k.check.forEach(c => out.push(c));
    if (k && k.ongoing && t.incidents.length < 3) out.push(`For an ongoing problem, a log of each time it happens is the main proof (${t.incidents.length} so far).`);
    if (["fence", "encroachment"].includes(t.kind) && t.survey !== "yes") out.push(t.survey === "ordered" ? "A survey is ordered; wait for it before a demand." : "There's no survey yet. A line dispute usually turns on one.");
    if (t.hoa === "yes") out.push("There's an HOA: its rules may cover this and give a complaint process. The HOA dispute tool tracks that.");
    if (t.ordinance) out.push(`Ordinance noted: ${t.ordinance}. Code enforcement can act on it without a lawsuit.`);
    if (!t.letterSentOn && !t.demandSentOn) out.push("A calm first letter often settles it; keep a copy and send it in a way you can prove.");
    if (t.demandSentOn && d.replyBy < today && !t.mediationOn && !t.filedOn) out.push(`The ${t.replyDays} days to reply to your demand ended ${longDate(d.replyBy)}. Next: mediation (many counties offer it free) or small claims.`);
    if (t.damages.length && t.damages.some(x => !x.source)) out.push("Add where each amount comes from (a written estimate, invoice or receipt); the court will want to see it.");
    if (t.damages.length < 2 && ["tree", "fence", "water", "encroachment"].includes(t.kind)) out.push("Get two written repair estimates if you can.");
    if (l.by) out.push(l.by >= today ? `Time limit for property damage: ${l.years} years from ${longDate(l.from)}, about ${longDate(l.by)} (${l.cite}).${k && k.ongoing ? " For an ongoing nuisance each new harm may restart the clock, but don't count on it." : ""}` : `The ${l.years}-year time limit from ${longDate(l.from)} may have passed (${l.cite}); ongoing harm may still count.`);
    else if (t.state) out.push("Check the state's time limit for property damage.");
    return out;
  }

  const sign = name => `<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address]<br>[Phone]</p>`;
  const to = t => `<p>${esc(t.neighbor || "[Neighbor]")}<br>${esc(t.neighborAddress || "[Address]")}</p>`;
  function letterHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), k = KINDS[t.kind] || KINDS.other;
    return `<p>${esc(longDate(date))}</p>${to(t)}
<p>Dear ${esc(t.neighbor || "Neighbor")},</p>
<p>I'm writing about ${esc(k.label.toLowerCase())}${t.description ? `: ${esc(t.description)}` : ""}${t.startedOn ? `, which started around ${esc(longDate(t.startedOn))}` : ""}. I'd like to work this out between us.</p>
<p>Could we talk about it in the next two weeks? ${t.damages.length ? `The repairs are estimated at ${esc(money(total(caseData)))}. ` : ""}I'm happy to share photos and estimates.</p>
${sign(name)}`;
  }
  function demandHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), k = KINDS[t.kind] || KINDS.other;
    return `<p>${esc(longDate(date))}</p>${to(t)}
<p><strong>Re: ${esc(k.label)}${t.damageOn ? `, damage on ${esc(longDate(t.damageOn))}` : ""}</strong></p>
<p>${t.letterSentOn ? `I wrote to you on ${esc(longDate(t.letterSentOn))} about this. ` : ""}${esc(t.description || "[What happened]")}.</p>
${t.damages.length ? `<p>The cost is:</p><ul>${t.damages.map(x => `<li>${esc(x.label)}: ${esc(money(x.amount))}${x.source ? ` (${esc(x.source)})` : ""}</li>`).join("")}</ul><p><strong>Total: ${esc(money(total(caseData)))}</strong></p>` : ""}
<p>Please ${t.damages.length ? "pay this amount" : "[what you want done]"} within ${t.replyDays} days of this letter. If we can't resolve it, I'm willing to try mediation; otherwise I may file in small claims court.</p>
${sign(name)}`;
  }
  function mediationHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), k = KINDS[t.kind] || KINDS.other;
    return `<p>${esc(longDate(date))}</p><p>[County dispute resolution or mediation center]</p>
<p><strong>Re: Request for mediation of a neighbor dispute</strong></p>
<p>I'd like to schedule mediation with my neighbor, ${esc(t.neighbor || "[name]")}, ${esc(t.neighborAddress || "[address]")}, about ${esc(k.label.toLowerCase())}${t.description ? ` (${esc(t.description)})` : ""}.${t.demandSentOn ? ` I sent a written demand on ${esc(longDate(t.demandSentOn))}.` : ""}</p>
<p>Please tell me how to start and whether there's a fee.</p>
${sign(name)}`;
  }
  function smallClaimsOutlineHtml(caseData) {
    const t = read(caseData), k = KINDS[t.kind] || KINDS.other, l = limit(caseData);
    return `<h2>Outline: small claims against a neighbor</h2>
<p><em>Use the court's own small claims form. This outline organizes the facts and proof.</em></p>
<ol>
<li><strong>Who:</strong> ${esc(t.neighbor || "[neighbor]")}, ${esc(t.neighborAddress || "[address]")}.</li>
<li><strong>What happened:</strong> ${esc(k.label)}${t.description ? `: ${esc(t.description)}` : ""}${t.damageOn ? `, on ${esc(longDate(t.damageOn))}` : t.startedOn ? `, since ${esc(longDate(t.startedOn))}` : ""}.</li>
${t.incidents.length ? `<li><strong>Each time it happened:</strong><ul>${t.incidents.map(i => `<li>${esc(i.on)}${i.time ? ` ${esc(i.time)}` : ""}: ${esc(i.what)}${i.proof ? ` (${esc(i.proof)})` : ""}</li>`).join("")}</ul></li>` : ""}
<li><strong>Asking for:</strong> ${t.damages.length ? `${esc(money(total(caseData)))}: ${t.damages.map(x => `${esc(x.label)} ${esc(money(x.amount))}`).join("; ")}` : "[amount and how you got it]"}.</li>
<li><strong>Tried first:</strong> ${[t.letterSentOn && `letter ${esc(longDate(t.letterSentOn))}`, t.demandSentOn && `demand ${esc(longDate(t.demandSentOn))}`, t.mediationOn && `mediation ${esc(longDate(t.mediationOn))}`].filter(Boolean).join("; ") || "[letters, calls, mediation]"}.</li>
<li><strong>Proof to bring:</strong> photos, ${t.survey === "yes" ? "the survey, " : ""}estimates and receipts, the incident log, letters, any police or code enforcement reports.</li>
</ol>
<p><em>${l.by ? `Time limit: about ${esc(longDate(l.by))} (${esc(l.cite)}). ` : ""}Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), l = limit(caseData), out = [];
    const push = (id, title, due, rule) => { if (due && due >= today) out.push({ id, type: "filing", kind: "neighbor", title, due, rule, steps: [], servedOn: t.demandSentOn || l.from, method: "", count: 1, done: false }); };
    if (!t.filedOn && !t.mediationOn) push("nd-reply", "Neighbor's time to answer the demand ends", d.replyBy, `${t.replyDays} days set in the demand letter`);
    if (!t.filedOn) push("nd-limit", "Time limit for property damage", l.by, `${l.years} years (${l.cite})`);
    return out;
  }

  return { STATES, KINDS, read, set, addIncident, addDamage, remove, total, limit, dates, warnings, letterHtml, demandHtml, mediationHtml, smallClaimsOutlineHtml, deadlineEntries, money };
});
