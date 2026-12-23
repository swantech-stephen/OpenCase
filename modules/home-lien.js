// A contractor or supplier put a lien on my home (#923). Contractors, subcontractors and suppliers can record a
// mechanic's (construction) lien against a home they worked on, sometimes even when the owner already paid the
// general contractor. Each state sets its own clock: a last day to record the lien after the last work, and a last
// day for the lienholder to sue to enforce it, after which the lien generally stops being enforceable. This keeps the
// lien, the payments and lien waivers, and works out those dates from a short table of states (the rest: enter your
// state's numbers), then flags a late lien, a lien past its enforcement window, a missing preliminary notice and
// payments already covered by an unconditional waiver. Drafts a demand to release the lien and a request for waivers.
// Kept as:
//
//   caseData.homeLien = { claimant, role, address, amount (cents), state, singleFamily, lastWorkOn, recordedOn, suedOn,
//     prelimNotice: "yes"|"no"|"", recordDays, enforceDays, releaseAskedOn, notes,
//     payments: [{ id, date, to, amount (cents), waiver: none|conditional|unconditional }] }
//
// Pure logic with no DOM code, shared by the browser (window.HomeLien) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HomeLien = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y, m - 1 + n, dd)); if (x.getUTCDate() !== dd) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const int = v => { const n = parseInt(String(v == null ? "" : v), 10); return Number.isFinite(n) && n > 0 && n < 3000 ? n : 0; };
  const id = () => Math.random().toString(36).slice(2, 10);

  const ROLES = { contractor: "The contractor I hired", sub: "A subcontractor my contractor hired", supplier: "A supplier of materials", other: "Someone else" };
  const WAIVERS = { none: "No waiver", conditional: "Conditional waiver (counts once the payment clears)", unconditional: "Unconditional waiver" };
  // record: days after the last work to record; recordMonths (single-family) where the statute counts months; enforce: days after recording to sue
  const STATES = {
    CA: { record: 90, enforce: 90, cite: "Cal. Civ. Code §§ 8412, 8460", note: "Shorter (30 or 60 days) if the owner recorded a notice of completion." },
    FL: { record: 90, enforce: 365, cite: "Fla. Stat. §§ 713.08, 713.22", note: "The owner can shorten the time to sue to 60 days by recording a notice of contest of lien." },
    GA: { record: 90, enforce: 365, cite: "O.C.G.A. § 44-14-361.1", note: "The lienholder must also record a notice that it sued within 30 days of filing." },
    NY: { recordMonths: 4, recordMonthsOther: 8, enforce: 365, cite: "N.Y. Lien Law §§ 10, 17", note: "4 months for a single-family home, 8 months otherwise; the lienholder can extend once by a recorded extension." }
  };
  const DATES = ["lastWorkOn", "recordedOn", "suedOn", "releaseAskedOn"];
  const TEXT = ["claimant", "address", "notes"];

  function read(caseData) {
    const t = caseData && caseData.homeLien && typeof caseData.homeLien === "object" ? caseData.homeLien : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), role: ROLES[t.role] ? t.role : "contractor", amount: cents(t.amount), singleFamily: t.singleFamily !== false && t.singleFamily !== "false",
      prelimNotice: ["yes", "no"].includes(t.prelimNotice) ? t.prelimNotice : "", recordDays: int(t.recordDays), enforceDays: int(t.enforceDays),
      payments: (Array.isArray(t.payments) ? t.payments : []).filter(x => x && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), to: str(x.to), amount: cents(x.amount), waiver: WAIVERS[x.waiver] ? x.waiver : "none" })).sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.homeLien = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    if ("role" in f && str(f.role) && !ROLES[str(f.role)]) return { error: `role is one of ${Object.keys(ROLES).join(", ")}.` };
    if ("prelimNotice" in f && !["yes", "no", ""].includes(str(f.prelimNotice))) return { error: "prelimNotice is yes, no or blank." };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("role" in f && str(f.role)) t.role = str(f.role);
    if ("prelimNotice" in f) t.prelimNotice = str(f.prelimNotice);
    if ("amount" in f) t.amount = typeof f.amount === "number" ? Math.round(f.amount * 100) : dollars(f.amount);
    if ("singleFamily" in f) t.singleFamily = f.singleFamily === true || f.singleFamily === "true";
    ["recordDays", "enforceDays"].forEach(k => { if (k in f) t[k] = int(f[k]); });
    return { record: save(caseData, t) };
  }
  /** { date, to (who was paid), amount (dollars), waiver: none|conditional|unconditional } */
  function addPayment(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the payment date as YYYY-MM-DD." };
    const amount = typeof f.amount === "number" ? Math.round(f.amount * 100) : dollars(f.amount);
    if (!amount) return { error: "Give the amount paid." };
    if (f.waiver && !WAIVERS[str(f.waiver)]) return { error: `waiver is one of ${Object.keys(WAIVERS).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), to: str(f.to), amount, waiver: str(f.waiver) || "none" };
    t.payments.push(x); save(caseData, t);
    return { payment: x };
  }
  function removePayment(caseData, rid) {
    const t = read(caseData), n = t.payments.length;
    t.payments = t.payments.filter(x => x.id !== rid);
    if (t.payments.length === n) return { error: `No payment ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** The record-by and sue-by dates: from the state table, or the numbers entered for another state */
  function dates(caseData) {
    const t = read(caseData), s = STATES[t.state];
    let recordBy = "", enforceBy = "", source = "";
    if (t.lastWorkOn) {
      if (t.recordDays) { recordBy = addDays(t.lastWorkOn, t.recordDays); source = "entered"; }
      else if (s && s.record) { recordBy = addDays(t.lastWorkOn, s.record); source = s.cite; }
      else if (s && s.recordMonths) { recordBy = addMonths(t.lastWorkOn, t.singleFamily ? s.recordMonths : s.recordMonthsOther); source = s.cite; }
    }
    if (t.recordedOn) {
      if (t.enforceDays) enforceBy = addDays(t.recordedOn, t.enforceDays);
      else if (s) enforceBy = addDays(t.recordedOn, s.enforce);
    }
    return { recordBy, enforceBy, source, known: !!s };
  }
  function payments(caseData) {
    const t = read(caseData), paid = t.payments.reduce((s, x) => s + x.amount, 0);
    const waived = t.payments.filter(x => x.waiver === "unconditional").reduce((s, x) => s + x.amount, 0);
    return { paid, waived };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), P = payments(caseData), s = STATES[t.state], out = [];
    if (!d.known && !t.recordDays) out.push(t.state ? `SuperSuit doesn't have ${t.state}'s lien deadlines built in. Look up your state's mechanic's lien statute and enter its numbers (days to record after the last work, days to sue after recording).` : "Enter your state to work out the lien deadlines.");
    if (s && s.note) out.push(`${t.state}: ${s.note} (${s.cite})`);
    if (d.recordBy && t.recordedOn && t.recordedOn > d.recordBy) out.push(`The lien was recorded ${t.recordedOn}, after the last day to record (${d.recordBy}) from the last work date you entered. A late lien can be challenged; check the last-work date they claim.`);
    if (d.enforceBy) {
      if (!t.suedOn && today > d.enforceBy) out.push(`The time for the lienholder to sue to enforce the lien ran out ${d.enforceBy} and no suit is recorded. Ask them in writing to release it; many states let a court order a release if they don't.`);
      else if (!t.suedOn) out.push(`The lienholder has until about ${d.enforceBy} to sue to enforce the lien. If they don't, it generally can no longer be enforced.`);
      else out.push(`They sued ${t.suedOn}. Watch the court's deadline to answer.`);
    }
    if (t.role !== "contractor" && t.prelimNotice === "no") out.push("You got no preliminary notice from this subcontractor or supplier. Many states require one early in the job for them to have lien rights against the owner; check yours.");
    if (t.role !== "contractor" && P.paid) out.push(`You've paid ${money(P.paid)}. In some states, paying the general contractor in full limits what subcontractors and suppliers can collect from you; in others it doesn't. Ask your contractor for lien waivers from everyone it hired.`);
    if (P.waived) out.push(`${money(P.waived)} of your payments came with an unconditional waiver. A lien for work covered by that waiver should be released.`);
    if (t.amount && P.paid && t.role === "contractor" && P.paid >= t.amount) out.push("Your payments to this contractor add up to the lien amount or more; ask for an itemized account.");
    out.push("A lien on your home can block a sale or refinance; don't ignore it. Title companies can sometimes help clear one with a bond.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  function releaseHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), P = payments(caseData), late = d.recordBy && t.recordedOn && t.recordedOn > d.recordBy, expired = d.enforceBy && !t.suedOn && today > d.enforceBy;
    return p(`To: ${esc(t.claimant) || "[lienholder]"}`) + p(`Re: Demand to release the lien on ${esc(t.address) || "[property address]"}${t.recordedOn ? `, recorded ${longDate(t.recordedOn)}` : ""}${t.amount ? `, claiming ${money(t.amount)}` : ""}`)
      + p("I demand that you record a release of this lien. The reasons:")
      + `<ul>${[late && `It was recorded after the last day allowed (${longDate(d.recordBy)}) from the last day work or materials were furnished (${longDate(t.lastWorkOn)}).`,
        expired && `The time to sue to enforce it ended ${longDate(d.enforceBy)} and no suit was filed.`,
        P.waived && `${money(P.waived)} was paid with an unconditional lien waiver.`,
        t.role !== "contractor" && t.prelimNotice === "no" && "I received no preliminary notice from you.",
        "[Any other reason: the work was paid for, the amount includes items not furnished, etc.]"].filter(Boolean).map(x => `<li>${x}</li>`).join("")}</ul>`
      + p("Please record the release within 10 days and send me a copy. If you believe something is owed, send an itemized statement with the dates work or materials were furnished.")
      + p(`${esc(name) || "[your name]"}`);
  }
  function waiverHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return p("To: [my general contractor]") + p(`Re: Lien waivers for work at ${esc(t.address) || "[property address]"}`)
      + p(`${esc(t.claimant) || "A subcontractor or supplier"} has recorded a lien against my home${t.amount ? ` for ${money(t.amount)}` : ""}. I have paid you for this work.`)
      + p("Please send, within 10 days: a list of every subcontractor and supplier on the job, proof you paid each one, and an unconditional lien waiver from each for the work paid. Please also resolve this lien and have it released.")
      + p(`${esc(name) || "[your name]"}`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.homeLien) return [];
    const t = read(caseData), d = dates(caseData), out = [];
    if (d.enforceBy && !t.suedOn && d.enforceBy >= today) out.push({ id: "hln-enforce", type: "watch", kind: "home-lien", title: `Last day for ${t.claimant || "the lienholder"} to sue on the lien`, due: d.enforceBy, rule: STATES[t.state] && !t.enforceDays ? STATES[t.state].cite : "The number of days you entered", steps: ["If no suit is filed by then, ask for a release in writing."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { ROLES, WAIVERS, STATES, read, set, addPayment, removePayment, dates, payments, warnings, releaseHtml, waiverHtml, deadlineEntries, money };
});
