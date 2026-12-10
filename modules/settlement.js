// Settlement (issue #175): a log of offers and counteroffers, and the parts of a demand letter and a mediation
// statement built from the case: the facts from the chronology, liability claim by claim from the proof chart,
// and damages from the damages table. Pure logic shared by the browser and the tests; the dialog and drafts are in
// open-settlement.js.
//   caseData.settlement = { offers: [{ id, date, from: "us" | "them", amount (cents, as in damages.js), terms }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Settlement = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const board = () => (isNode ? require("./case-board") : self.CaseBoard);
  const damages = () => (isNode ? require("./damages") : self.Damages);
  const str = v => (v == null ? "" : String(v));
  const stripTags = t => str(t).replace(/\s*#\[[^\]]*\]/g, "").replace(/\s+([.,;:])/g, "$1").trim();
  const when = d => { const t = Date.parse(d); return Number.isNaN(t) ? Infinity : t; };
  let seq = 0;

  function state(caseData) {
    const s = caseData.settlement && typeof caseData.settlement === "object" && !Array.isArray(caseData.settlement) ? caseData.settlement : {};
    s.offers = Array.isArray(s.offers) ? s.offers.filter(o => o && typeof o === "object") : [];
    caseData.settlement = s;
    return s;
  }

  /** Offers oldest first */
  function offers(caseData) {
    return state(caseData).offers.slice().sort((a, b) => when(a.date) - when(b.date));
  }

  function addOffer(caseData, { date = "", from = "us", amount = 0, terms = "" } = {}) {
    const o = { id: `off-${Date.now().toString(36)}-${(seq++).toString(36)}`, date: str(date), from: from === "them" ? "them" : "us", amount: damages().parseAmount(str(amount)) || 0, terms: str(terms) };
    state(caseData).offers.push(o);
    return o;
  }

  function removeOffer(caseData, id) {
    const s = state(caseData);
    s.offers = s.offers.filter(o => o.id !== id);
  }

  /** The latest offer from each side, and the gap between them: { ours, theirs, gap } */
  function standing(caseData) {
    const list = offers(caseData);
    const last = from => list.filter(o => o.from === from).pop() || null;
    const ours = last("us"), theirs = last("them");
    return { ours, theirs, gap: ours && theirs ? Math.abs(ours.amount - theirs.amount) : null };
  }

  /** The chronology facts for the letter, in date order, without denied ones: [{ date, text, status }] */
  function facts(caseData) {
    return (caseData.timeline || [])
      .filter(t => t && str(t.event).trim() && str(t.status) !== "Denied")
      .map(t => ({ date: str(t.date), text: stripTags(t.event), status: str(t.status) }))
      .sort((a, b) => when(a.date) - when(b.date));
  }

  /** Each claim with its proven elements (strengths) and its gaps (weaknesses, with the advice to close them). */
  function liability(caseData) {
    const B = board();
    return B.proofChart(caseData).map(c => ({
      label: c.label,
      title: c.title,
      strengths: c.elements.filter(e => e.status === "admitted" || e.status === "supported").map(e => ({ text: stripTags(e.text), status: e.status, proof: [...e.admissions, ...e.exhibits].map(stripTags).slice(0, 3) })),
      weaknesses: c.elements.filter(e => e.status === "none" || e.status === "disputed").map(e => ({ text: stripTags(e.text), status: e.status, advice: B.gapAdvice(e), against: e.against.map(stripTags) }))
    }));
  }

  /** Damages for the letter: the kept lines with their support, and the totals */
  function damagesSummary(caseData, today) {
    const D = damages();
    return { lines: D.kept(caseData), totals: D.totals(caseData, today), money: D.money };
  }

  return { state, offers, addOffer, removeOffer, standing, facts, liability, damagesSummary, stripTags };
});
