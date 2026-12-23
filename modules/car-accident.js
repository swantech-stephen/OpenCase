// Car accident, property damage (#855). Another driver damaged your car and won't pay, or their insurer is slow:
// the crash, the other driver and both insurers, witnesses, each item of damage (repair, rental, towing, diminished
// value, the deductible), the time limit to sue for property damage from the state's table (limitations.js), a
// demand with a date to answer, and drafts: a claim letter to the other insurer, a demand letter with the damages
// table, and a small claims statement of claim. Kept as:
//
//   caseData.carAccident = { state, date, place, reportNumber, policeAgency, otherDriver, otherPlate, otherInsurer,
//     otherClaimNumber, otherAdjuster, myInsurer, myClaimNumber, collision, uninsured, injured, claimFiledOn,
//     demandSentOn, demandDays, status: open|offered|denied|paid, offer (cents), notes,
//     damages: [{ id, kind, amount (cents), note }], witnesses: [{ id, name, contact, note }] }
//
// Pure logic with no DOM code, shared by the browser (window.CarAccident) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CarAccident = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const lim = () => (typeof module === "object" && module.exports ? require("./limitations") : self.Limitations);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  // Stored amounts are cents (numbers); typed amounts are dollars (strings).
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  const KINDS = {
    repair: "Repair estimate or bill", rental: "Rental car or loss of use", towing: "Towing and storage", diminished: "Diminished value",
    deductible: "My deductible", total: "Total loss (value of the car)", property: "Things in the car", other: "Other"
  };
  const STATUS = { open: "Waiting", offered: "Made an offer", denied: "Denied", paid: "Paid" };
  const TEXT = ["state", "place", "reportNumber", "policeAgency", "otherDriver", "otherPlate", "otherInsurer", "otherClaimNumber", "otherAdjuster", "myInsurer", "myClaimNumber", "notes"];
  const DATES = ["date", "claimFiledOn", "demandSentOn"];
  const FLAGS = ["collision", "uninsured", "injured"];

  function read(caseData) {
    const t = caseData && caseData.carAccident && typeof caseData.carAccident === "object" ? caseData.carAccident : {};
    const out = { status: STATUS[t.status] ? t.status : "", offer: amount(t.offer), demandDays: Number(t.demandDays) > 0 ? Math.min(90, Math.round(Number(t.demandDays))) : 30,
      damages: (Array.isArray(t.damages) ? t.damages : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), kind: KINDS[x.kind] ? x.kind : "other", amount: amount(x.amount), note: str(x.note) })),
      witnesses: (Array.isArray(t.witnesses) ? t.witnesses : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), name: str(x.name), contact: str(x.contact), note: str(x.note) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    out.state = out.state.toUpperCase();
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    FLAGS.forEach(k => { out[k] = t[k] === true; });
    return out;
  }
  const save = (caseData, t) => { caseData.carAccident = t; return t; };

  /** offer is in dollars. Returns { record } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("status" in f && str(f.status) && !STATUS[f.status]) return { error: `Status is one of: ${Object.keys(STATUS).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 2000); });
    if ("state" in f) t.state = str(f.state).toUpperCase().slice(0, 4);
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    FLAGS.forEach(k => { if (k in f) t[k] = f[k] === true || f[k] === "true" || f[k] === "on"; });
    if ("status" in f) t.status = str(f.status);
    if ("offer" in f) t.offer = dollars(f.offer);
    if ("demandDays" in f) t.demandDays = Number(f.demandDays) > 0 ? Math.min(90, Math.round(Number(f.demandDays))) : 30;
    return { record: save(caseData, t) };
  }

  function addDamage(caseData, f = {}) {
    const a = dollars(f.amount);
    if (!a) return { error: "Give the amount in dollars." };
    const t = read(caseData), d = { id: id(), kind: KINDS[f.kind] ? f.kind : "other", amount: a, note: str(f.note).slice(0, 500) };
    t.damages.push(d); save(caseData, t);
    return { damage: d };
  }
  function addWitness(caseData, f = {}) {
    if (!str(f.name)) return { error: "Give the witness's name." };
    const t = read(caseData), w = { id: id(), name: str(f.name).slice(0, 200), contact: str(f.contact).slice(0, 300), note: str(f.note).slice(0, 500) };
    t.witnesses.push(w); save(caseData, t);
    return { witness: w };
  }
  function remove(caseData, list, rid) {
    const t = read(caseData);
    if (!["damages", "witnesses"].includes(list)) return { error: "List is damages or witnesses." };
    const n = t[list].length;
    t[list] = t[list].filter(x => x.id !== rid);
    if (t[list].length === n) return { error: `No item ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** What to ask the other driver's insurer for. With collision coverage, your own insurer pays the repair less the deductible, so you ask the other side for the deductible and what your policy didn't cover. */
  function totals(caseData) {
    const t = read(caseData), byKind = {};
    t.damages.forEach(d => { byKind[d.kind] = (byKind[d.kind] || 0) + d.amount; });
    const total = t.damages.reduce((n, d) => n + d.amount, 0);
    return { byKind, total, rows: Object.entries(byKind).map(([k, c]) => ({ kind: k, label: KINDS[k], amount: c })) };
  }

  function dates(caseData) {
    const t = read(caseData), out = { limitBy: "", cite: "", years: null, demandAnswerBy: "" };
    if (t.date) {
      const L = lim(), state = t.state || str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase();
      const p = L && L.periodFor(state, "property-damage");
      if (p) { out.years = p.years; out.cite = p.cite; out.limitBy = L.addYears(t.date, p.years); }
    }
    if (t.demandSentOn) out.demandAnswerBy = addDays(t.demandSentOn, t.demandDays);
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    if (!t.date) out.push("Enter the date of the accident; the time limit to sue counts from it.");
    else if (!d.limitBy) out.push("Pick the state where it happened to see the time limit for property damage. Check it in the state's statute; it is often 2 to 6 years.");
    else {
      const left = daysBetween(today, d.limitBy);
      if (left < 0) out.push(`The usual time limit for property damage (${d.years} years, ${d.cite}) ended ${d.limitBy}. Some exceptions exist; check before giving up.`);
      else if (left <= 120) out.push(`Only ${left} days left before the usual time limit (${d.limitBy}, ${d.cite}). Insurers don't stop that clock; file in small claims or the right court before then.`);
    }
    if (t.injured) out.push("Anyone hurt? This window is for damage to the car. Injury claims have their own time limits and medical records; many lawyers take injury cases for a share of the recovery, so it costs nothing to ask.");
    if (!t.reportNumber) out.push("Get the police crash report; it names the drivers, insurers and often who was cited.");
    if (!t.otherInsurer && !t.uninsured) out.push("Find the other driver's insurance company (on the crash report or the card they gave you) and open a claim with them.");
    if (t.uninsured) out.push("The other driver had no insurance: check your own policy for uninsured motorist property damage or collision coverage, and you can still sue the driver.");
    if (t.collision) out.push("With collision coverage, your insurer can fix the car now (less the deductible) and then go after the other insurer. Ask your insurer to include your deductible in that claim, and ask the other insurer for what your policy didn't cover, like a rental.");
    if (t.damages.some(x => x.kind === "diminished")) out.push("For diminished value, get a written appraisal of what the car lost in value after the repair. Most states allow it against the at-fault driver.");
    if (d.demandAnswerBy && t.status !== "paid") out.push(d.demandAnswerBy < today ? `The date you gave for an answer (${d.demandAnswerBy}) has passed. Small claims is the next step if the amount fits the court's limit.` : `You asked for an answer by ${d.demandAnswerBy}.`);
    if (t.status === "denied") out.push("Ask the insurer to put the denial and its reasons in writing. If it says its driver wasn't at fault, you can still sue the driver; the court decides fault.");
    if (t.status === "offered" && t.offer) { const tot = totals(caseData).total; if (tot && t.offer < tot) out.push(`The offer (${money(t.offer)}) is ${money(tot - t.offer)} less than your damages (${money(tot)}). Ask which items it left out and why.`); }
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const table = rows => `<table style="border-collapse: collapse; margin: 0 0 12pt 0;">${rows.map(r => `<tr><td style="padding: 2pt 12pt 2pt 0;">${esc(r.label)}</td><td style="padding: 2pt 0; text-align: right;">${money(r.amount)}</td></tr>`).join("")}</table>`;
  const crash = t => `the accident on ${esc(longDate(t.date) || "[date]")}${t.place ? ` at ${esc(t.place)}` : ""}`;

  function claimLetterHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p(`${esc(t.otherInsurer || "[Insurance company]")}<br>Claims Department${t.otherAdjuster ? `<br>Attn: ${esc(t.otherAdjuster)}` : ""}`) +
      p(`<strong>Re: Property damage claim against your insured, ${esc(t.otherDriver || "[driver's name]")}${t.otherClaimNumber ? `; Claim No. ${esc(t.otherClaimNumber)}` : ""}</strong>`) +
      p(`Your insured's vehicle${t.otherPlate ? ` (plate ${esc(t.otherPlate)})` : ""} struck my vehicle in ${crash(t)}.${t.reportNumber ? ` The police report number is ${esc(t.reportNumber)}${t.policeAgency ? ` (${esc(t.policeAgency)})` : ""}.` : ""}`) +
      p("I am making a claim for the damage to my vehicle and my related costs. Please confirm in writing that you have opened this claim, give me the adjuster's name and contact information, and tell me what you need from me to inspect the vehicle and decide the claim.") +
      p("Please keep all records about this accident, including your insured's statement and any photos.") + p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address]<br>[Phone and email]`);
  }

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), tot = totals(caseData);
    const by = addDays(today, t.demandDays);
    return p(esc(longDate(today))) + p(`${esc(t.otherInsurer || t.otherDriver || "[Insurance company or driver]")}${t.otherAdjuster ? `<br>Attn: ${esc(t.otherAdjuster)}` : ""}`) +
      p(`<strong>Re: Demand for payment of property damage${t.otherClaimNumber ? `; Claim No. ${esc(t.otherClaimNumber)}` : ""}</strong>`) +
      p(`${t.otherDriver ? esc(t.otherDriver) : "Your insured"} caused ${crash(t)}, which damaged my vehicle.${t.reportNumber ? ` Police report No. ${esc(t.reportNumber)}.` : ""}`) +
      p("My damages are:") + (tot.rows.length ? table([...tot.rows, { label: "Total", amount: tot.total }]) : p("[Each item of damage and its amount]")) +
      p(`Copies of the estimates, bills and photos are enclosed. Please pay ${tot.total ? money(tot.total) : "[total]"} by ${esc(longDate(by))}. If I don't receive payment or a written answer by then, I plan to file suit in small claims court without further notice.`) +
      p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address]<br>[Phone and email]`);
  }

  function smallClaimsHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), tot = totals(caseData);
    const pp = s => `<p style="text-indent: 0.5in; margin: 0 0 12pt 0;">${s}</p>`;
    return `<p style="text-align: center; font-weight: bold; margin: 0 0 12pt 0;">STATEMENT OF CLAIM</p>` +
      pp(`1. On ${esc(longDate(t.date) || "[date]")}${t.place ? `, at ${esc(t.place)}` : ""}, the defendant, ${esc(t.otherDriver || "[driver's name]")}, drove a vehicle that struck the plaintiff's vehicle.`) +
      pp("2. The defendant did not use reasonable care in driving, and the collision was caused by the defendant's negligence. [Say what happened: rear-ended at a red light, ran a stop sign, changed lanes into the car.]") +
      pp(`3. The collision damaged the plaintiff's vehicle and caused the plaintiff these losses:`) + (tot.rows.length ? table([...tot.rows, { label: "Total", amount: tot.total }]) : pp("[Each item and amount]")) +
      pp(`4. The plaintiff asked ${esc(t.otherInsurer ? `the defendant's insurer, ${t.otherInsurer},` : "the defendant")} to pay${t.demandSentOn ? ` on ${esc(longDate(t.demandSentOn))}` : ""}, and ${t.status === "denied" ? "the claim was denied" : t.status === "offered" ? "the offer did not cover the damage" : "it has not been paid"}.`) +
      pp(`The plaintiff asks for judgment against the defendant for ${tot.total ? money(tot.total) : "[total]"}, plus court costs.`) +
      p(`______________________________<br>${esc(name || "[Your name]")}, Plaintiff<br>[Address]<br>[Phone]`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "car-accident", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    if (t.status !== "paid") push("cwr-limit", "Last day to sue for the car damage", d.limitBy, d.cite ? `${d.years} years for property damage (${d.cite})` : "Property damage time limit", ["File in small claims or the right court before this date if it isn't settled."]);
    if (t.status !== "paid") push("cwr-demand", "Answer due on the car damage demand", d.demandAnswerBy, "The date in your demand letter", ["If unpaid, prepare the small claims statement of claim."]);
    return out;
  }

  return { KINDS, STATUS, read, set, addDamage, addWitness, remove, totals, dates, warnings, claimLetterHtml, demandHtml, smallClaimsHtml, deadlineEntries, money };
});
