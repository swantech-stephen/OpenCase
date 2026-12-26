// Vehicle claim (#793): a car or truck that keeps going back to the shop. The vehicle, each repair visit (dates in
// and out, mileage, the problem, what was done, the repair order), attempts per problem and days out of service,
// a check against the state's lemon law presumption numbers, a notice to the manufacturer, and the end of the
// state's coverage period as a date to watch. The numbers are the usual presumption thresholds; each law has
// conditions (notice, a final repair attempt, arbitration first) that the note for the state names. Pure: shared
// with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VehicleClaim = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // months/miles: the period the presumption counts repairs in. attempts: same problem; safety: a defect likely to
  // cause death or serious injury; days: cumulative days out of service for repairs.
  const STATES = {
    GA: { name: "Georgia", law: "O.C.G.A. § 10-1-780 et seq. (Motor Vehicle Warranty Rights Act)", months: 24, miles: 24000, attempts: 3, safety: 1, days: 30,
      note: "Georgia requires written notice to the manufacturer and a final repair attempt, and a request for the state's arbitration before going to court. New vehicles only." },
    FL: { name: "Florida", law: "Fla. Stat. § 681.101 et seq.", months: 24, miles: null, attempts: 3, safety: null, days: 15,
      note: "Florida requires written notice to the manufacturer (by certified or express mail) giving it a final chance to repair, and its dispute program or the state's arbitration board before going to court. New vehicles only." },
    NC: { name: "North Carolina", law: "N.C. Gen. Stat. § 20-351 et seq.", months: 24, miles: 24000, attempts: 4, safety: null, days: 20,
      note: "North Carolina counts 20 business days out of service in any 12-month period, and may require written notice to the manufacturer. New vehicles only." },
    TX: { name: "Texas", law: "Tex. Occ. Code § 2301.601 et seq.", months: 24, miles: 24000, attempts: 4, safety: 2, days: 30,
      note: "Texas counts attempts in two parts (two in the first 12 months or 12,000 miles and two more in the next), needs written notice to the manufacturer, and a complaint filed with the Texas DMV within 6 months after the earliest of the warranty ending, 24 months or 24,000 miles." },
    CA: { name: "California", law: "Cal. Civ. Code § 1793.22 (Tanner Act)", months: 18, miles: 18000, attempts: 4, safety: 2, days: 30,
      note: "California's presumption needs direct written notice to the manufacturer for some attempts, and it may require its certified dispute program first. The Song-Beverly Act covers some used vehicles sold with a warranty." },
    US: { name: "Federal (Magnuson-Moss)", law: "15 U.S.C. § 2301 et seq.", months: null, miles: null, attempts: null, safety: null, days: null,
      note: "The federal warranty law has no fixed number: a warrantor gets a reasonable number of attempts. It covers used vehicles sold with a written warranty, and a dealer's own written warranty." }
  };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[^\d.]/g, "")); return Number.isFinite(n) && String(v).trim() !== "" ? Math.round(n) : null; };
  const addMonths = (d, m) => { const t = new Date(ms(d)); t.setUTCMonth(t.getUTCMonth() + m); return iso(t.getTime()); };

  const FIELDS = ["year", "make", "model", "vin", "condition", "boughtOn", "deliveredOn", "purchaseMiles", "dealer", "manufacturer", "warrantyEnds", "state", "noticeSentOn", "price"];

  function read(caseData) {
    const v = caseData && caseData.vehicleClaim && typeof caseData.vehicleClaim === "object" ? caseData.vehicleClaim : {};
    const out = { visits: Array.isArray(v.visits) ? v.visits : [] };
    FIELDS.forEach(k => { out[k] = v[k] == null ? "" : v[k]; });
    return out;
  }
  function store(caseData) {
    if (!caseData.vehicleClaim || typeof caseData.vehicleClaim !== "object") caseData.vehicleClaim = {};
    return caseData.vehicleClaim;
  }
  function stateOf(caseData) {
    const s = read(caseData).state || str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase();
    return STATES[s] ? s : "US";
  }

  function set(caseData, fields = {}) {
    for (const k of ["boughtOn", "deliveredOn", "warrantyEnds", "noticeSentOn"]) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    if (fields.condition && !["new", "used"].includes(fields.condition)) return { error: "condition is new or used." };
    if (fields.state && !STATES[String(fields.state).toUpperCase()]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (fields.vin && !/^[A-HJ-NPR-Z0-9]{17}$/i.test(str(fields.vin))) return { error: "A VIN is 17 letters and numbers (no I, O or Q)." };
    const v = store(caseData);
    FIELDS.forEach(k => {
      if (fields[k] === undefined) return;
      v[k] = k === "purchaseMiles" || k === "price" ? num(fields[k]) : k === "state" || k === "vin" ? str(fields[k]).toUpperCase() : str(fields[k]);
    });
    return { vehicle: read(caseData) };
  }

  const nextId = list => `R${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(1)) || 0), 0) + 1}`;

  /** A repair visit: { inOn, outOn, miles, problem, work, ro, safety } */
  function addVisit(caseData, { inOn, outOn, miles, problem, work, ro, safety } = {}) {
    if (!isDate(inOn)) return { error: "When did it go into the shop? (YYYY-MM-DD)" };
    if (outOn && !isDate(outOn)) return { error: "When did you get it back? (YYYY-MM-DD)" };
    if (outOn && outOn < inOn) return { error: "It can't come back before it went in." };
    if (!str(problem)) return { error: "What was the problem you reported?" };
    const v = store(caseData);
    v.visits = Array.isArray(v.visits) ? v.visits : [];
    const visit = { id: nextId(v.visits), inOn, outOn: outOn || "", miles: num(miles), problem: str(problem), work: str(work), ro: str(ro), safety: Boolean(safety) };
    v.visits.push(visit);
    v.visits.sort((a, b) => (a.inOn < b.inOn ? -1 : a.inOn > b.inOn ? 1 : 0));
    return { visit };
  }
  function updateVisit(caseData, id, fields = {}) {
    const v = store(caseData), visit = (v.visits || []).find(x => x.id === id);
    if (!visit) return { error: `No repair visit ${id}.` };
    if (fields.outOn !== undefined) { if (fields.outOn && (!isDate(fields.outOn) || fields.outOn < visit.inOn)) return { error: "Check the date you got it back." }; visit.outOn = fields.outOn || ""; }
    ["work", "ro"].forEach(k => { if (fields[k] !== undefined) visit[k] = str(fields[k]); });
    if (fields.safety !== undefined) visit.safety = Boolean(fields.safety);
    if (fields.miles !== undefined) visit.miles = num(fields.miles);
    return { visit };
  }
  function removeVisit(caseData, id) {
    const v = store(caseData), before = (v.visits || []).length;
    v.visits = (v.visits || []).filter(x => x.id !== id);
    return v.visits.length !== before;
  }

  /** Calendar days a visit kept the vehicle, counting the day in and the day out; open visits count to today */
  function daysOut(visit, today = todayIso()) {
    const end = visit.outOn || today;
    return Math.max(1, Math.round((ms(end) - ms(visit.inOn)) / 86400000) + 1);
  }

  /** The end of the state's period: { endsOn, endsAtMiles } */
  function period(caseData) {
    const v = read(caseData), rule = STATES[stateOf(caseData)], start = v.deliveredOn || v.boughtOn;
    return {
      endsOn: rule.months && isDate(start) ? addMonths(start, rule.months) : "",
      endsAtMiles: rule.miles != null && v.purchaseMiles != null ? v.purchaseMiles + rule.miles : null
    };
  }
  function inPeriod(caseData, visit) {
    const p = period(caseData);
    if (p.endsOn && visit.inOn > p.endsOn) return false;
    if (p.endsAtMiles != null && visit.miles != null && visit.miles > p.endsAtMiles) return false;
    return true;
  }

  const key = s => str(s).toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ");

  /** Attempts per problem (grouped by the problem's wording) and days out of service */
  function totals(caseData, { today = todayIso() } = {}) {
    const visits = read(caseData).visits;
    const groups = new Map();
    let days = 0, daysInPeriod = 0;
    visits.forEach(x => {
      const k = key(x.problem);
      if (!groups.has(k)) groups.set(k, { problem: x.problem, attempts: 0, inPeriod: 0, safety: false, visits: [] });
      const g = groups.get(k), within = inPeriod(caseData, x), d = daysOut(x, today);
      g.attempts++; if (within) g.inPeriod++; g.safety = g.safety || x.safety; g.visits.push(x.id);
      days += d; if (within) daysInPeriod += d;
    });
    return { visits: visits.length, days, daysInPeriod, problems: [...groups.values()].sort((a, b) => b.attempts - a.attempts) };
  }

  /** How the record compares with the state's numbers */
  function check(caseData, opts = {}) {
    const st = stateOf(caseData), rule = STATES[st], t = totals(caseData, opts);
    const met = [];
    t.problems.forEach(p => {
      if (rule.attempts && p.inPeriod >= rule.attempts) met.push(`"${p.problem}" was repaired ${p.inPeriod} times in the period (${rule.attempts} or more).`);
      else if (rule.safety && p.safety && p.inPeriod >= rule.safety) met.push(`"${p.problem}" is a safety problem repaired ${p.inPeriod} time${p.inPeriod === 1 ? "" : "s"} in the period (${rule.safety} or more for a safety defect).`);
    });
    if (rule.days && t.daysInPeriod >= rule.days) met.push(`The vehicle was out of service ${t.daysInPeriod} days in the period (${rule.days} or more).`);
    return { state: st, rule, totals: t, met, period: period(caseData) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const v = read(caseData), st = stateOf(caseData), rule = STATES[st], p = period(caseData), out = [];
    if (!v.boughtOn && !v.deliveredOn) out.push("Enter the date you bought it or took delivery: the state's period counts from it.");
    if (v.condition === "used" && st !== "US" && st !== "CA") out.push(`${rule.name}'s lemon law covers new vehicles. A used vehicle may be covered by a written warranty under the federal law, or by the dealer's own warranty.`);
    if (p.endsOn && p.endsOn < today) out.push(`The ${rule.name} period ended ${p.endsOn}. Repairs after it don't count toward the presumption.`);
    else if (p.endsOn && (ms(p.endsOn) - ms(today)) / 86400000 <= 60) out.push(`The ${rule.name} period ends ${p.endsOn}. Repairs within it count; send notice to the manufacturer before then.`);
    v.visits.forEach(x => { if (!x.ro) out.push(`Repair visit on ${x.inOn} has no repair order number. Ask the shop for a copy of every repair order, even when they say they found nothing.`); });
    if (v.visits.some(x => !x.outOn)) out.push("A repair visit has no return date: days out of service are counted to today until you enter it.");
    if (!v.noticeSentOn && check(caseData, { today }).met.length) out.push("The record meets the numbers above. Most states also require written notice to the manufacturer before the presumption applies: draft the notice.");
    if (rule.note) out.push(rule.note);
    return out;
  }

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  function visitsTable(caseData, opts = {}) {
    const v = read(caseData);
    const rows = v.visits.map(x => `<tr><td>${esc(fmt(x.inOn))}</td><td>${esc(fmt(x.outOn) || "still in the shop")}</td><td>${daysOut(x, opts.today)}</td><td>${x.miles != null ? x.miles.toLocaleString("en-US") : ""}</td><td>${esc(x.problem)}${x.safety ? " (safety)" : ""}</td><td>${esc(x.work)}</td><td>${esc(x.ro)}</td></tr>`).join("");
    return `<table style="width:100%; border-collapse:collapse" border="1" cellpadding="4"><thead><tr><th>In</th><th>Out</th><th>Days</th><th>Miles</th><th>Problem reported</th><th>Work done</th><th>Repair order</th></tr></thead><tbody>${rows || `<tr><td colspan="7">No repair visits yet.</td></tr>`}</tbody></table>`;
  }

  /** The written notice to the manufacturer. me: the sender's name */
  function noticeHtml(caseData, { me = "", today = todayIso() } = {}) {
    const v = read(caseData), c = check(caseData, { today });
    const car = [v.year, v.make, v.model].filter(Boolean).join(" ") || "[vehicle]";
    return `<p>${esc(fmt(today))}</p>
<p>${esc(v.manufacturer || "[Manufacturer]")}<br>[Address from the owner's manual or warranty booklet]</p>
<p><strong>Re: Notice of defect and request for final repair attempt; ${esc(car)}, VIN ${esc(v.vin || "[VIN]")}</strong></p>
<p>I ${v.condition === "used" ? "bought" : "bought new"} this vehicle${v.dealer ? ` from ${esc(v.dealer)}` : ""} on ${esc(fmt(v.boughtOn || v.deliveredOn) || "[date]")}${v.purchaseMiles != null ? ` with ${v.purchaseMiles.toLocaleString("en-US")} miles` : ""}. It has a defect that has not been fixed after repeated repair attempts under the warranty. It has been in the shop ${c.totals.visits} time${c.totals.visits === 1 ? "" : "s"}, for ${c.totals.days} days in all:</p>
${visitsTable(caseData, { today })}
<p>${c.totals.problems.map(p => `"${esc(p.problem)}": ${p.attempts} repair attempt${p.attempts === 1 ? "" : "s"}.`).join(" ")}</p>
<p>Under ${esc(c.rule.law)}, I am giving you written notice of the defect and the opportunity for a final repair attempt. Please tell me in writing where and when to bring the vehicle. If the defect cannot be repaired, I ask that you replace the vehicle or refund the purchase price as the law provides.</p>
<p>Copies of the repair orders are enclosed.</p>
<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>[Address, phone and email]</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const v = read(caseData), st = stateOf(caseData), p = period(caseData);
    if (!p.endsOn || p.endsOn < today || !v.visits.length) return [];
    return [{ id: "vehicle-period", type: "watch", kind: "vehicle-period", title: `End of the ${STATES[st].name} lemon law period`, due: p.endsOn,
      rule: `${STATES[st].months} months${STATES[st].miles ? ` or ${STATES[st].miles.toLocaleString("en-US")} miles` : ""} (${STATES[st].law})`,
      steps: ["Repairs after this date don't count toward the presumption.", "Send the written notice to the manufacturer before it."], servedOn: v.deliveredOn || v.boughtOn, method: "", count: 1, done: false }];
  }

  return { STATES, FIELDS, read, set, stateOf, addVisit, updateVisit, removeVisit, daysOut, period, totals, check, warnings, visitsTable, noticeHtml, deadlineEntries };
});
