// Premises and dog-bite injury (#891). Hurt on someone else's property (a slip and fall, broken stairs, poor
// lighting) or bitten by a dog: what happened, the owner and their insurer, the hazard or the dog, reports,
// witnesses, losses with totals, the state's dog-bite rule, the time limit to sue for personal injury
// (limitations.js), and drafts: a notice of claim, a request to keep video, and a demand letter. Kept as:
//
//   caseData.premisesInjury = { kind: fall|dog|other, state, date, place, owner, ownerKind: private|business|government,
//     hazard, dogOwner, dogDescription, animalControlNumber, vaccinated: yes|no|unknown, reportNumber, insurer,
//     claimNumber, adjuster, status: open|offered|denied|paid, offer (cents), demandSentOn, demandDays, notes,
//     losses: [{ id, kind, amount (cents), note }], witnesses: [{ id, name, contact, note }] }
//
// Pure logic with no DOM code, shared by the browser (window.PremisesInjury) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PremisesInjury = factory();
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
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  const KIND = { fall: "Slip, trip or fall", dog: "Dog bite or attack", other: "Other hazard on the property" };
  const OWNER = { private: "A person (home or rental)", business: "A business (store, restaurant, apartment complex)", government: "A government (city, county, state, school)" };
  const LOSS = { medical: "Medical bills", future: "Future medical care", wages: "Lost wages", property: "Damaged property (glasses, phone, clothes)", travel: "Travel to treatment", other: "Other" };
  const STATUS = { open: "Waiting", offered: "Made an offer", denied: "Denied", paid: "Paid" };
  const TEXT = ["state", "place", "owner", "hazard", "dogOwner", "dogDescription", "animalControlNumber", "reportNumber", "insurer", "claimNumber", "adjuster", "notes"];
  const DATES = ["date", "demandSentOn"];

  // The state's dog-bite rule. strict: the owner is liable even for a first bite (often with exceptions for
  // trespassers or provoking the dog); one-bite: you show the owner knew or should have known the dog was dangerous.
  const DOG_RULES = {
    CA: { rule: "strict", cite: "Cal. Civ. Code § 3342" }, FL: { rule: "strict", cite: "Fla. Stat. § 767.04" },
    IL: { rule: "strict", cite: "510 ILCS 5/16" }, MI: { rule: "strict", cite: "Mich. Comp. Laws § 287.351" },
    OH: { rule: "strict", cite: "Ohio Rev. Code § 955.28" }, AZ: { rule: "strict", cite: "Ariz. Rev. Stat. § 11-1025" },
    MA: { rule: "strict", cite: "Mass. Gen. Laws ch. 140, § 155" }, MN: { rule: "strict", cite: "Minn. Stat. § 347.22" },
    WA: { rule: "strict", cite: "Wash. Rev. Code § 16.08.040" }, NJ: { rule: "strict", cite: "N.J. Stat. § 4:19-16" },
    GA: { rule: "modified", cite: "O.C.G.A. § 51-2-7", note: "Georgia: show the dog was vicious or dangerous and the owner knew, or the dog was off a leash where a local law required one." },
    TX: { rule: "one-bite", cite: "common law" }, NY: { rule: "one-bite", cite: "common law; N.Y. Agric. & Mkts. Law § 121 for vet and some medical costs" },
    VA: { rule: "one-bite", cite: "common law" }, NC: { rule: "one-bite", cite: "common law; N.C. Gen. Stat. § 67-4.4 for dangerous dogs" }
  };
  const RULE_TEXT = { strict: "strict liability: the owner is usually responsible even if the dog never bit before", "one-bite": "a \"one-bite\" rule: you show the owner knew or should have known the dog could be dangerous", modified: "a mixed rule" };

  function read(caseData) {
    const t = caseData && caseData.premisesInjury && typeof caseData.premisesInjury === "object" ? caseData.premisesInjury : {};
    const out = { kind: KIND[t.kind] ? t.kind : "fall", ownerKind: OWNER[t.ownerKind] ? t.ownerKind : "", vaccinated: ["yes", "no", "unknown"].includes(t.vaccinated) ? t.vaccinated : "",
      status: STATUS[t.status] ? t.status : "", offer: amount(t.offer), demandDays: Number(t.demandDays) > 0 ? Math.min(90, Math.round(Number(t.demandDays))) : 30,
      losses: (Array.isArray(t.losses) ? t.losses : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), kind: LOSS[x.kind] ? x.kind : "other", amount: amount(x.amount), note: str(x.note) })),
      witnesses: (Array.isArray(t.witnesses) ? t.witnesses : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), name: str(x.name), contact: str(x.contact), note: str(x.note) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    out.state = out.state.toUpperCase();
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.premisesInjury = t; return t; };

  /** offer is in dollars. Returns { record } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("kind" in f && !KIND[f.kind]) return { error: `kind is one of: ${Object.keys(KIND).join(", ")}.` };
    if ("ownerKind" in f && str(f.ownerKind) && !OWNER[f.ownerKind]) return { error: `ownerKind is one of: ${Object.keys(OWNER).join(", ")}.` };
    if ("vaccinated" in f && str(f.vaccinated) && !["yes", "no", "unknown"].includes(f.vaccinated)) return { error: "vaccinated is yes, no or unknown." };
    if ("status" in f && str(f.status) && !STATUS[f.status]) return { error: `status is one of: ${Object.keys(STATUS).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 2000); });
    if ("state" in f) t.state = str(f.state).toUpperCase().slice(0, 4);
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    ["kind", "ownerKind", "vaccinated", "status"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("offer" in f) t.offer = dollars(f.offer);
    if ("demandDays" in f) t.demandDays = Number(f.demandDays) > 0 ? Math.min(90, Math.round(Number(f.demandDays))) : 30;
    return { record: save(caseData, t) };
  }

  function addLoss(caseData, f = {}) {
    const a = dollars(f.amount);
    if (!a) return { error: "Give the amount in dollars." };
    const t = read(caseData), x = { id: id(), kind: LOSS[f.kind] ? f.kind : "other", amount: a, note: str(f.note).slice(0, 500) };
    t.losses.push(x); save(caseData, t);
    return { loss: x };
  }
  function addWitness(caseData, f = {}) {
    if (!str(f.name)) return { error: "Give the witness's name." };
    const t = read(caseData), w = { id: id(), name: str(f.name).slice(0, 200), contact: str(f.contact).slice(0, 300), note: str(f.note).slice(0, 500) };
    t.witnesses.push(w); save(caseData, t);
    return { witness: w };
  }
  function remove(caseData, list, rid) {
    const t = read(caseData);
    if (!["losses", "witnesses"].includes(list)) return { error: "List is losses or witnesses." };
    const n = t[list].length;
    t[list] = t[list].filter(x => x.id !== rid);
    if (t[list].length === n) return { error: `No item ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  function totals(caseData) {
    const t = read(caseData), byKind = {};
    t.losses.forEach(d => { byKind[d.kind] = (byKind[d.kind] || 0) + d.amount; });
    const total = t.losses.reduce((n, d) => n + d.amount, 0);
    return { byKind, total, rows: Object.entries(byKind).map(([k, c]) => ({ kind: k, label: LOSS[k], amount: c })) };
  }

  const stateOf = (caseData, t) => t.state || str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase();
  function dogRule(caseData) { const t = read(caseData), r = DOG_RULES[stateOf(caseData, t)]; return r ? { state: stateOf(caseData, t), ...r, text: RULE_TEXT[r.rule] } : null; }

  function dates(caseData) {
    const t = read(caseData), out = { limitBy: "", cite: "", years: null, demandAnswerBy: "" };
    if (t.date) {
      const L = lim(), p = L && L.periodFor(stateOf(caseData, t), "personal-injury");
      if (p) { out.years = p.years; out.cite = p.cite; out.limitBy = L.addYears(t.date, p.years); }
    }
    if (t.demandSentOn) out.demandAnswerBy = addDays(t.demandSentOn, t.demandDays);
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    if (!t.date) out.push("Enter the date you were hurt; the time limit to sue counts from it.");
    else if (!d.limitBy) out.push("Pick the state where it happened to see the time limit for personal injury. Check it in the state's statute; it is often 1 to 3 years.");
    else {
      const left = daysBetween(today, d.limitBy);
      if (left < 0) out.push(`The usual time limit for personal injury (${d.years} years, ${d.cite}) ended ${d.limitBy}. Some exceptions exist (for example for minors); check before giving up.`);
      else if (left <= 180) out.push(`Only ${left} days left before the usual time limit (${d.limitBy}, ${d.cite}). Talking with an insurer doesn't stop that clock.`);
    }
    if (t.ownerKind === "government") out.push("A government owner usually must get a written notice of claim first, often within 6 months or less, long before the time limit to sue. See Before you sue: notices and affidavits.");
    if (t.kind === "dog") {
      const r = dogRule(caseData);
      if (r) out.push(`${r.state} uses ${r.text} (${r.cite}).${r.note ? ` ${r.note}` : ""} Check the statute for exceptions, such as trespassing or provoking the dog.`);
      else out.push("Dog-bite rules differ by state: some make the owner liable even for a first bite, others need proof the owner knew the dog was dangerous. Look up your state's statute.");
      if (!t.animalControlNumber) out.push("Report the bite to animal control and get the report number; it records the dog, the owner and any earlier complaints.");
      if (t.vaccinated !== "yes") out.push("Ask for the dog's rabies vaccination record, and tell your doctor if you can't get it.");
      out.push("A homeowner's or renter's policy often covers dog bites. Ask the owner for their insurer.");
    } else {
      if (!t.hazard) out.push("Describe the hazard exactly: what it was, where, how long it was there, and whether there was a warning sign.");
      out.push("Photograph the spot and your shoes, and ask in writing that the owner keep any video right away; many systems record over it within days.");
      if (t.ownerKind === "business" && !t.reportNumber) out.push("Ask the business for a copy or the number of its incident report.");
    }
    out.push("Get medical care and keep every bill, record and receipt. Pain and suffering is part of an injury claim but has no fixed number; many injury lawyers work for a share of the recovery and a first talk is often free.");
    if (d.demandAnswerBy && t.status !== "paid") out.push(d.demandAnswerBy < today ? `The date you gave for an answer (${d.demandAnswerBy}) has passed.` : `You asked for an answer by ${d.demandAnswerBy}.`);
    if (t.status === "offered" && t.offer) { const tot = totals(caseData).total; if (tot && t.offer < tot) out.push(`The offer (${money(t.offer)}) is less than your bills and losses so far (${money(tot)}), before pain and suffering.`); }
    out.push("Don't sign a release or give a recorded statement before you know all your injuries. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const table = rows => `<table style="border-collapse: collapse; margin: 0 0 12pt 0;">${rows.map(r => `<tr><td style="padding: 2pt 12pt 2pt 0;">${esc(r.label)}</td><td style="padding: 2pt 0; text-align: right;">${money(r.amount)}</td></tr>`).join("")}</table>`;
  const what = t => t.kind === "dog"
    ? `I was bitten by a dog${t.dogDescription ? ` (${esc(t.dogDescription)})` : ""}${t.dogOwner ? ` owned by ${esc(t.dogOwner)}` : ""} on ${esc(longDate(t.date) || "[date]")}${t.place ? ` at ${esc(t.place)}` : ""}.`
    : `I was injured on ${esc(longDate(t.date) || "[date]")}${t.place ? ` at ${esc(t.place)}` : ""}${t.hazard ? ` because of ${esc(t.hazard)}` : ""}.`;
  const to = t => p(`${esc(t.insurer || t.owner || t.dogOwner || "[Owner or insurance company]")}${t.adjuster ? `<br>Attn: ${esc(t.adjuster)}` : ""}`);
  const re = (t, s) => p(`<strong>Re: ${s}${t.claimNumber ? `; Claim No. ${esc(t.claimNumber)}` : ""}</strong>`);
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address]<br>[Phone and email]`);

  function noticeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + to(t) + re(t, `Notice of injury claim${t.owner ? ` against ${esc(t.owner)}` : ""}`) +
      p(what(t)) + (t.reportNumber || t.animalControlNumber ? p(`Report number${t.reportNumber && t.animalControlNumber ? "s" : ""}: ${esc([t.reportNumber, t.animalControlNumber && `animal control ${t.animalControlNumber}`].filter(Boolean).join("; "))}.`) : "") +
      p("This letter gives notice that I am making a claim for my injuries and losses. Please send this to your liability insurer, give me the insurer's name and the claim number, and confirm in writing that you received it.") +
      p("Please keep all records about this incident, including video, photos, incident reports, maintenance and inspection records, and witness names.") + sign(name);
  }

  function preserveHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p(esc(t.owner || "[Owner or business]")) + re(t, "Request to keep video and records") +
      p(what(t)) +
      p(`Please keep, and do not record over or delete, all video from every camera that shows ${t.place ? esc(t.place) : "the area"} from two hours before to two hours after the incident, and all incident reports, cleaning and inspection logs, and maintenance records for that area for the 30 days before it. ${t.kind === "dog" ? "Please also keep records about the dog, including vaccination and any earlier complaints." : ""}`) +
      p("These records may be evidence in a claim. Please confirm in writing that they are being kept.") + sign(name);
  }

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), tot = totals(caseData), by = addDays(today, t.demandDays);
    return p(esc(longDate(today))) + to(t) + re(t, "Demand for payment of injury claim") + p(what(t)) +
      p("[Describe your injuries, the treatment you received, and how they affect your daily life and work.]") +
      p("My bills and losses so far are:") + (tot.rows.length ? table([...tot.rows, { label: "Total", amount: tot.total }]) : p("[Each bill or loss and its amount]")) +
      p(`Copies of the bills, records and photos are enclosed. I ask for payment of $[amount, including pain and suffering] by ${esc(longDate(by))}. If I don't receive payment or a written answer by then, I plan to file suit.`) + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "premises-injury", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    if (t.status !== "paid") push("pmi-limit", "Last day to sue for the injury", d.limitBy, d.cite ? `${d.years} years for personal injury (${d.cite})` : "Personal injury time limit", ["File in the right court before this date if it isn't settled."]);
    if (t.status !== "paid") push("pmi-demand", "Answer due on the injury demand", d.demandAnswerBy, "The date in your demand letter", ["If unpaid, decide whether to file suit."]);
    return out;
  }

  return { KIND, OWNER, LOSS, STATUS, DOG_RULES, read, set, addLoss, addWitness, remove, totals, dogRule, dates, warnings, noticeHtml, preserveHtml, demandHtml, deadlineEntries, money };
});
