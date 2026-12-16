// Offers of judgment (#504): a formal offer to let judgment be entered for an amount (Fed. R. Civ. P. 68; O.C.G.A.
// § 9-11-68 in Georgia). If the other side turns it down and does worse at trial, the rule can shift costs (and in
// Georgia, attorney's fees) to them. Logs offers made and received with the deadline to accept (on the calendar),
// and once there's a result shows what the rule could shift, as numbers from Time & costs, never as advice.
//
//   caseData.offersOfJudgment = [{ id: "OJ1", from: "us" | "them", madeOn, servedBy, amount (cents), terms,
//     includesCosts, status: "open" | "accepted" | "rejected" | "expired" | "withdrawn", decidedOn }]
//   caseData.offerResult = { amount (cents), date, noLiability }
//
// The rules were entered from memory and are marked unchecked; each links its text.
// Pure logic, no DOM code; shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OffersOfJudgment = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => { try { return isNode ? require(p) : self[g]; } catch { return null; } };
  const sides = () => need("PartySide", "./party-side");
  const costs = () => need("TimeCosts", "./time-costs");
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const cents = v => { if (typeof v === "number") return Math.round(v); const m = /-?\d[\d,]*(?:\.\d{1,2})?/.exec(str(v).replace(/[\s$]/g, "")); return m ? Math.round(Number(m[0].replace(/,/g, "")) * 100) : 0; };
  const money = c => `$${(Math.abs(Number(c) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const pretty = d => (ISO.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : d);

  const STATUSES = { open: "Open", accepted: "Accepted", rejected: "Rejected", expired: "Expired (not accepted in time)", withdrawn: "Withdrawn" };
  const SERVED = { email: "Email", mail: "Mail", hand: "Hand delivery", efile: "E-filing service" };
  const RULES = {
    US: { cite: "Fed. R. Civ. P. 68", days: 14, mailDays: 3, mailCite: "Fed. R. Civ. P. 6(d)", who: "defendant",
      shift: "If the judgment the other side obtains is not more favorable than the unaccepted offer, they must pay the costs incurred after the offer was made (attorney's fees only where the underlying law counts them as costs).",
      source: "https://www.law.cornell.edu/rules/frcp/rule_68" },
    GA: { cite: "O.C.G.A. § 9-11-68", days: 30, mailDays: 0, who: "either",
      shift: "A defendant's rejected offer: if the final judgment is no liability or less than 75% of the offer, the defendant can recover reasonable attorney's fees and expenses from the date of rejection. A plaintiff's rejected offer: if the judgment is more than 125% of the offer, the plaintiff can recover them from that date.",
      source: "https://law.justia.com/codes/georgia/title-9/chapter-11/article-8/section-9-11-68/" }
  };
  const ruleOf = id => RULES[id] || null;

  const list = caseData => (Array.isArray(caseData.offersOfJudgment) ? caseData.offersOfJudgment : (caseData.offersOfJudgment = []));
  const find = (caseData, id) => list(caseData).find(o => str(o.id).toLowerCase() === str(id).toLowerCase()) || null;
  const weDefend = caseData => { const P = sides(); return !!P && P.ourSide(caseData && caseData.partyRole) === "DEFENDANT"; };
  /** Whether the person who made the offer is the defendant */
  const byDefendant = (caseData, o) => (o.from === "us") === weDefend(caseData);

  function clean(f, old = {}) {
    const v = { ...old, ...f };
    return {
      from: v.from === "them" ? "them" : "us", madeOn: iso(v.madeOn), servedBy: SERVED[v.servedBy] ? v.servedBy : "email",
      amount: Math.max(0, cents(v.amount)), terms: str(v.terms).slice(0, 2000), includesCosts: v.includesCosts === true || v.includesCosts === "true" || v.includesCosts === "on",
      status: STATUSES[v.status] ? v.status : "open", decidedOn: iso(v.decidedOn)
    };
  }

  /** The last day to accept: the rule's days after service (plus 3 for mail in federal court), moved off a weekend */
  function deadline(offer, lawId) {
    const r = ruleOf(lawId);
    if (!r || !iso(offer.madeOn)) return { date: "", text: r ? "Add the date the offer was served." : "This court's rule isn't on record here; check it for the time to accept." };
    let d = addDays(offer.madeOn, r.days + (offer.servedBy === "mail" ? r.mailDays : 0));
    const day = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (day === 6) d = addDays(d, 2); else if (day === 0) d = addDays(d, 1);
    return { date: d, text: `${r.days} days after service${offer.servedBy === "mail" && r.mailDays ? ` plus ${r.mailDays} for mail (${r.mailCite})` : ""} (${r.cite})` };
  }

  /** Expires open offers whose deadline has passed */
  function refresh(caseData, lawId, today) {
    list(caseData).forEach(o => { const d = deadline(o, lawId).date; if (o.status === "open" && d && today > d) { o.status = "expired"; o.decidedOn = d; } });
  }

  function add(caseData, fields) {
    const c = clean(fields);
    if (!c.amount) return { error: "What amount is the offer?" };
    const n = list(caseData).reduce((m, o) => Math.max(m, Number(str(o.id).replace(/\D/g, "")) || 0), 0) + 1;
    const offer = { id: `OJ${n}`, ...c };
    list(caseData).push(offer);
    return { offer };
  }
  function update(caseData, id, fields) {
    const o = find(caseData, id);
    if (!o) return { error: `No offer of judgment ${id}.` };
    Object.assign(o, clean(fields, o));
    if (o.status !== "open" && !o.decidedOn && fields.status) o.decidedOn = iso(fields.decidedOn);
    return { offer: o };
  }
  function remove(caseData, id) {
    const before = list(caseData).length;
    caseData.offersOfJudgment = list(caseData).filter(o => str(o.id).toLowerCase() !== str(id).toLowerCase());
    return caseData.offersOfJudgment.length < before;
  }

  /** Keeps one "deadline to accept" entry per open offer on the clerk calendar */
  function syncCalendar(caseData, lawId) {
    const cal = Array.isArray(caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : (caseData.clerkCalendarEvents = []);
    const want = new Map();
    list(caseData).filter(o => o.status === "open").forEach(o => {
      const d = deadline(o, lawId).date;
      if (d) want.set(o.id, { type: "Deadline", date: d, title: `Last day to accept offer of judgment ${o.id} (${o.from === "us" ? "our offer" : "their offer"}, ${money(o.amount)})`, offerOfJudgment: o.id });
    });
    for (let i = cal.length - 1; i >= 0; i--) {
      const e = cal[i];
      if (!e || !e.offerOfJudgment) continue;
      if (want.has(e.offerOfJudgment)) { Object.assign(e, want.get(e.offerOfJudgment)); want.delete(e.offerOfJudgment); }
      else cal.splice(i, 1);
    }
    want.forEach(e => cal.push(e));
  }

  /** Our costs (and fees) in Time & costs dated on or after a day, in cents */
  function ourSince(caseData, since) {
    const T = costs();
    const out = { costs: 0, fees: 0 };
    if (!T) return out;
    T.list(caseData).forEach(e => { if (since && str(e.date) && str(e.date) < since) return; if (e.kind === "time") out.fees += T.valueOf(e); else out.costs += T.valueOf(e); });
    return out;
  }

  /**
   * What the rule could mean for one unaccepted offer, given the result. Numbers only:
   * { applies: true | false | null, why, since, shifts, ours: { costs, fees }, payer: "us" | "them" }
   */
  function comparison(caseData, offer, result, lawId) {
    const r = ruleOf(lawId);
    const res = result || caseData.offerResult || {};
    if (!r) return { applies: null, why: "This court's offer-of-judgment rule isn't on record here." };
    if (!["rejected", "expired"].includes(offer.status)) return { applies: null, why: "The rule matters only for an offer that wasn't accepted." };
    if (res.amount == null && !res.noLiability) return { applies: null, why: "Add the result (the judgment) to compare." };
    const since = offer.decidedOn || deadline(offer, lawId).date || offer.madeOn;
    const judged = res.noLiability ? 0 : cents(res.amount);
    const dfd = byDefendant(caseData, offer);
    let applies, why;
    if (lawId === "US") {
      if (!dfd) return { applies: false, why: "Rule 68 offers are made by the side defending a claim; a plaintiff's offer doesn't shift costs under it." };
      applies = !res.noLiability && judged <= offer.amount;
      why = res.noLiability ? "The defendant won outright, so Rule 68 doesn't apply (other cost rules may)." : `Judgment ${money(judged)} is ${applies ? "not more" : "more"} than the offer of ${money(offer.amount)}.`;
    } else {
      if (dfd) { applies = res.noLiability || judged < offer.amount * 0.75; why = `Judgment ${money(judged)} is ${applies ? "less" : "not less"} than 75% of the offer (${money(Math.round(offer.amount * 0.75))}).`; }
      else { applies = judged > offer.amount * 1.25; why = `Judgment ${money(judged)} is ${applies ? "more" : "not more"} than 125% of the offer (${money(Math.round(offer.amount * 1.25))}).`; }
    }
    const offeror = offer.from; // who could recover
    return { applies, why, since, shifts: r.shift, cite: r.cite, payer: offeror === "us" ? "them" : "us", ours: offeror === "us" ? ourSince(caseData, since) : null, fees: lawId === "GA" };
  }

  /** The offer (served on the other side, not filed until accepted) */
  function offerHtml(caseData, offer, { lawId = "", party = "", other = "" } = {}) {
    const r = ruleOf(lawId) || { cite: "the applicable rule", days: 14 };
    const dfd = byDefendant(caseData, offer);
    const who = esc(party || (dfd ? "Defendant" : "Plaintiff"));
    return `<p style="text-indent:36pt">Under ${esc(r.cite)}, ${who} offers to allow judgment to be ${dfd ? "taken against" : "entered in favor of"} ${who} ${dfd ? `and in favor of ${esc(other || "Plaintiff")}` : `against ${esc(other || "Defendant")}`} in the amount of <strong>${money(offer.amount)}</strong>, ${offer.includesCosts ? "including all costs accrued to date" : "plus costs accrued to date"}.</p>
      ${offer.terms ? `<p style="text-indent:36pt">${esc(offer.terms)}</p>` : ""}
      <p style="text-indent:36pt">This offer may be accepted by serving written notice of acceptance within ${r.days} days after it is served. If it is not accepted in that time, it is considered withdrawn, and evidence of it is not admissible except in a proceeding to determine costs.</p>`;
  }

  /** The notice of acceptance (filed with the offer and proof of service) */
  function acceptanceHtml(caseData, offer, { lawId = "", party = "", other = "" } = {}) {
    const r = ruleOf(lawId) || { cite: "the applicable rule" };
    return `<p style="text-indent:36pt">${esc(party || "The undersigned")} accepts the offer of judgment served by ${esc(other || "the other party")}${offer.madeOn ? ` on ${esc(pretty(offer.madeOn))}` : ""} under ${esc(r.cite)}, in the amount of <strong>${money(offer.amount)}</strong>${offer.includesCosts ? ", including costs accrued to the date of the offer" : ", plus costs accrued to the date of the offer"}.</p>
      <p style="text-indent:36pt">A copy of the offer and proof of service are attached. ${esc(party || "The undersigned")} asks the clerk to enter judgment on these terms.</p>`;
  }

  return { STATUSES, SERVED, RULES, ruleOf, list, find, byDefendant, clean, deadline, refresh, add, update, remove, syncCalendar, ourSince, comparison, offerHtml, acceptanceHtml, money, cents };
});
