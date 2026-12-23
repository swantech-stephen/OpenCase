// Wedding or event vendor (#970). A venue, photographer, caterer, planner or DJ cancelled, didn't show, delivered
// part of what was promised, or won't refund a deposit. Whether a "non-refundable" deposit can be kept depends on the
// contract, who cancelled, and in many states whether the amount kept is a fair estimate of the vendor's real loss.
// Keeps the contract and its cancellation and force majeure clauses, each payment and how it was made, what happened,
// the documents (exhibits), and drafts a demand letter, a statement for a card dispute and an attorney general
// complaint.
//
//   caseData.eventVendor = { vendor, service, contractOn, eventOn, state, total (cents), payments: [{ id: P1, amount
//     (cents), on, method }], refunded (cents), cancelClause, forceMajeure, problem, whoCancelled, cancelledOn,
//     whatHappened, valueDelivered (cents), vendorKeeps (cents), demandSentOn, responseDays, answer, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.EventVendor) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EventVendor = factory();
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

  const SERVICES = { venue: "Venue", photo: "Photographer or videographer", catering: "Caterer", planner: "Planner", music: "DJ or band", flowers: "Florist", rentals: "Rentals", attire: "Dress or attire", other: "Other" };
  const METHODS = { card: "Credit card", debit: "Debit card", transfer: "Bank transfer", app: "Payment app (Zelle, Venmo, etc.)", check: "Check", cash: "Cash" };
  const PROBLEMS = { cancelled: "The vendor cancelled", noshow: "The vendor didn't show up", partial: "Only part was delivered", poor: "Not what the contract promised", mine: "I cancelled and they won't refund", event: "The event couldn't happen (weather, emergency, venue closed)" };
  const DEFAULT_RESPONSE_DAYS = 14;
  const TAG = "event-vendor";

  function read(caseData) {
    const t = caseData && caseData.eventVendor && typeof caseData.eventVendor === "object" ? caseData.eventVendor : {};
    return {
      vendor: str(t.vendor), service: SERVICES[t.service] ? t.service : "other", contractOn: date(t.contractOn), eventOn: date(t.eventOn), state: str(t.state).toUpperCase().slice(0, 2),
      total: stored(t.total), refunded: stored(t.refunded), valueDelivered: stored(t.valueDelivered), vendorKeeps: stored(t.vendorKeeps),
      payments: (Array.isArray(t.payments) ? t.payments : []).filter(p => p && p.id).map(p => ({ id: str(p.id), amount: stored(p.amount), on: date(p.on), method: METHODS[p.method] ? p.method : "card" })),
      cancelClause: str(t.cancelClause), forceMajeure: str(t.forceMajeure), problem: PROBLEMS[t.problem] ? t.problem : "", cancelledOn: date(t.cancelledOn), whatHappened: str(t.whatHappened),
      demandSentOn: date(t.demandSentOn), responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_RESPONSE_DAYS, answer: str(t.answer), docs: uids(t.docs)
    };
  }
  const save = (caseData, t) => { caseData.eventVendor = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["contractOn", "eventOn", "cancelledOn", "demandSentOn"]) if (k in f) { if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` }; t[k] = str(f[k]); }
    if ("service" in f && !SERVICES[f.service]) return { error: `service is one of ${Object.keys(SERVICES).join(", ")}.` };
    if ("problem" in f && str(f.problem) && !PROBLEMS[f.problem]) return { error: `problem is one of ${Object.keys(PROBLEMS).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    if ("responseDays" in f) { const n = Number(f.responseDays); if (!Number.isInteger(n) || n < 1 || n > 90) return { error: "responseDays is a whole number from 1 to 90." }; t.responseDays = n; }
    for (const k of ["vendor", "service", "cancelClause", "forceMajeure", "problem", "whatHappened", "answer"]) if (k in f) t[k] = str(f[k]);
    for (const k of ["total", "refunded", "valueDelivered", "vendorKeeps"]) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addPayment(caseData, f = {}) {
    const amount = dollars(f.amount);
    if (!amount) return { error: "amount is required." };
    if (f.method && !METHODS[f.method]) return { error: `method is one of ${Object.keys(METHODS).join(", ")}.` };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), id = `P${t.payments.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;
    const p = { id, amount, on: date(f.on), method: f.method || "card" };
    t.payments.push(p); save(caseData, t); return { payment: p };
  }
  function removePayment(caseData, id) { const t = read(caseData), n = t.payments.length; t.payments = t.payments.filter(p => p.id !== id); if (n === t.payments.length) return { error: `No payment ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  /** What was paid, and what to ask back: everything when the vendor didn't perform, less what was delivered, or less what the vendor says it can keep when you cancelled */
  function analysis(caseData) {
    const t = read(caseData);
    const paid = t.payments.reduce((s, p) => s + p.amount, 0);
    const keep = t.problem === "mine" ? t.vendorKeeps : ["partial", "poor"].includes(t.problem) ? t.valueDelivered : 0;
    const ask = Math.max(0, paid - t.refunded - keep);
    const byCard = t.payments.filter(p => p.method === "card" || p.method === "debit");
    return { paid, keep, ask, byCard: byCard.reduce((s, p) => s + p.amount, 0), unprotected: t.payments.filter(p => ["app", "cash", "transfer"].includes(p.method)).reduce((s, p) => s + p.amount, 0),
      respondBy: t.demandSentOn ? addDays(t.demandSentOn, t.responseDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (!t.cancelClause) out.push("Copy the contract's cancellation and refund clause word for word; most of the answer is there.");
    if (t.problem === "cancelled" || t.problem === "noshow") out.push("When the vendor doesn't perform, a deposit labeled non-refundable is usually still owed back: it was paid for a service that wasn't given.");
    if (t.problem === "mine") out.push("When you cancel, many states let a vendor keep a deposit only if it's a fair estimate of its real loss (for example, a date it couldn't rebook). Ask whether the date was rebooked.");
    if (t.problem === "event" || t.forceMajeure) out.push("A force majeure clause may excuse both sides when the event couldn't happen; read whether it says the deposit is returned, credited to a new date, or kept.");
    if (A.byCard) out.push(`You paid ${money(A.byCard)} by card. A card dispute for something not delivered may still be possible even months later; see Card billing dispute and ask the issuer.`);
    if (A.unprotected) out.push(`${money(A.unprotected)} was paid by app, transfer or cash, which usually can't be disputed; the demand letter and small claims are the path for that part.`);
    if (A.respondBy && !t.answer) out.push(today > A.respondBy ? `They didn't answer by ${A.respondBy}. Next steps: card dispute, attorney general complaint, small claims.` : `Response due ${A.respondBy}.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const payList = t => t.payments.length ? `<ul>${t.payments.map(x => `<li>${money(x.amount)}${x.on ? ` on ${longDate(x.on)}` : ""} by ${esc(METHODS[x.method].toLowerCase())}</li>`).join("")}</ul>` : p("[payments]");
  function demandHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    const respondBy = addDays(today, t.responseDays);
    return p(longDate(today)) + p(`To: ${esc(t.vendor) || "[vendor]"}`) + p(`Re: ${esc(SERVICES[t.service])} contract${t.contractOn ? ` dated ${longDate(t.contractOn)}` : ""} for ${t.eventOn ? longDate(t.eventOn) : "[event date]"}`)
      + p(`${t.problem ? esc(PROBLEMS[t.problem]) + "." : "[What happened.]"}${t.whatHappened ? ` ${esc(t.whatHappened)}` : ""}`)
      + p("I paid:") + payList(t)
      + (t.cancelClause ? p(`The contract says: “${esc(t.cancelClause)}”`) : "")
      + p(`I ask for a refund of ${A.ask ? money(A.ask) : "[amount]"}${A.keep ? ` (what I paid, less ${money(A.keep)}${t.problem === "mine" ? " you say you lost" : " for what was delivered"})` : ""} by ${longDate(respondBy)}.`)
      + (t.docs.length ? p("Enclosed:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "")
      + p("If I don't hear from you, I plan to dispute the charges with my card issuer, file a complaint with the state attorney general, and file in small claims court.") + sign(name);
  }
  function cardHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    const card = t.payments.filter(x => x.method === "card" || x.method === "debit");
    return p(longDate(today)) + p("To: [card issuer], disputes") + p(`Re: Charges from ${esc(t.vendor) || "[vendor]"}`)
      + p(`I dispute these charges because the service was ${t.problem === "noshow" || t.problem === "cancelled" ? "not provided" : "not provided as agreed"}:`)
      + (card.length ? `<ul>${card.map(x => `<li>${money(x.amount)}${x.on ? ` on ${longDate(x.on)}` : ""}</li>`).join("")}</ul>` : p("[charges]"))
      + p(`The event was ${t.eventOn ? `on ${longDate(t.eventOn)}` : "[date]"}. ${esc(t.whatHappened) || "[What happened.]"} ${t.demandSentOn ? `I asked the vendor for a refund on ${longDate(t.demandSentOn)}${t.answer ? `; their answer: ${esc(t.answer)}` : " and have had no refund"}.` : ""}`) + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.state) || "[state]"} Attorney General, consumer protection`) + p(`Re: Complaint about ${esc(t.vendor) || "[vendor]"} (${esc(SERVICES[t.service].toLowerCase())})`)
      + p(`I paid ${money(A.paid)} for services for an event on ${t.eventOn ? longDate(t.eventOn) : "[date]"}. ${t.problem ? esc(PROBLEMS[t.problem]) + "." : ""} ${esc(t.whatHappened)}`)
      + p(`I asked for ${money(A.ask)} back${t.demandSentOn ? ` on ${longDate(t.demandSentOn)}` : ""} and ${t.answer ? `was told: ${esc(t.answer)}` : "have not received it"}. I ask the office to help resolve this.`) + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.respondBy && !t.answer) out.push({ id: "evt-respond", type: "deadline", kind: "event-vendor", title: `Refund answer due from ${t.vendor || "the vendor"}`, due: A.respondBy, rule: `${t.responseDays} days after the demand`, steps: ["If no answer: card dispute, attorney general complaint, small claims."], servedOn: t.demandSentOn, method: "", count: 1, done: false });
    return out;
  }

  return { SERVICES, METHODS, PROBLEMS, TAG, read, set, addPayment, removePayment, attachDocs, analysis, warnings, demandHtml, cardHtml, complaintHtml, deadlineEntries, money };
});
