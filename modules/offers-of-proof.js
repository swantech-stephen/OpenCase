// Preserve errors at trial (#733). An appeal court can review a ruling that kept evidence out only if the record shows
// what the evidence would have been (an offer of proof, Fed. R. Evid. 103(a)(2); O.C.G.A. § 24-1-103(a)(2)), and a
// ruling that let evidence in only if a timely objection stated the specific ground (103(a)(1)). Reads live trial's
// objection log and exhibit rulings, sorts each into what's preserved and what still needs something (an offer of
// proof, a ruling, a curative instruction), and builds offers of proof: the question or exhibit, what the answer
// would have been, why it's relevant and admissible, a short script to say it and a written proffer to file.
// Pure logic shared with the tests; the window is open-offers-of-proof.js.
//   caseData.offersOfProof = [{ id "OP1", source ("note:<trial note id>" | "exhibit:<key>" | ""), witness, kind "testimony"|"exhibit",
//                               question, answer, exhibit, relevance, admissible, day, how "oral"|"written"|"both", madeOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OffersOfProof = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const live = () => (isNode ? require("./live-trial") : self.LiveTrial);
  const people = () => (isNode ? require("./people") : self.People);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isGA = law => str(law).toUpperCase() === "GA";
  const clause = v => str(v).replace(/^that\s+/i, "").replace(/[.\s]+$/, "");   // "that he knew." reads as "he knew" after "would testify that"

  const KINDS = { testimony: "Testimony", exhibit: "An exhibit" };
  const HOW = { oral: "Said on the record", written: "Filed in writing", both: "Both" };
  const STATUS = {
    "needs-proffer": "Needs an offer of proof", proffered: "Offer of proof made", "needs-ruling": "Get a ruling",
    preserved: "Preserved", curative: "Ask to strike it or for an instruction", ok: "Nothing needed"
  };

  const rule = law => (isGA(law) ? "O.C.G.A. § 24-1-103" : "Fed. R. Evid. 103");
  const list = caseData => (Array.isArray(caseData && caseData.offersOfProof) ? caseData.offersOfProof : []);
  const nameOf = (caseData, id) => { const p = people().list(caseData).find(x => x.id === id); return p ? p.name : str(id); };
  const clean = o => ({ id: str(o.id), source: str(o.source).slice(0, 200), witness: str(o.witness).slice(0, 100), kind: KINDS[o.kind] ? o.kind : "testimony",
    question: str(o.question).slice(0, 2000), answer: str(o.answer).slice(0, 4000), exhibit: str(o.exhibit).slice(0, 200), relevance: str(o.relevance).slice(0, 2000),
    admissible: str(o.admissible).slice(0, 2000), day: iso(o.day), how: HOW[o.how] ? o.how : "", madeOn: iso(o.madeOn) });

  /** Read-only list of offers. */
  function state(caseData) { return list(caseData).filter(o => o && o.id).map(clean); }
  function find(caseData, id) { return state(caseData).find(o => o.id === id) || null; }
  function add(caseData, fields = {}) {
    const all = state(caseData);
    if (fields.source && all.some(o => o.source === fields.source)) return { offer: all.find(o => o.source === fields.source), existing: true };
    const n = all.reduce((m, o) => Math.max(m, Number(o.id.replace(/\D/g, "")) || 0), 0) + 1;
    const offer = clean({ ...fields, id: `OP${n}` });
    caseData.offersOfProof = [...all, offer];
    return { offer };
  }
  function edit(caseData, id, fields = {}) {
    const all = state(caseData), i = all.findIndex(o => o.id === id);
    if (i < 0) return { error: `No offer of proof ${id}.` };
    all[i] = clean({ ...all[i], ...fields, id, source: all[i].source });
    caseData.offersOfProof = all;
    return { offer: all[i] };
  }
  function remove(caseData, id) { caseData.offersOfProof = state(caseData).filter(o => o.id !== id); return caseData.offersOfProof; }

  /** Every ruling at trial, with what it needs to be preserved for appeal. Newest last. */
  function review(caseData) {
    const offers = state(caseData), bySource = new Map(offers.map(o => [o.source, o]));
    const out = [];
    const notes = (Array.isArray(caseData && caseData.trialNotes) ? caseData.trialNotes : []).filter(n => n && n.kind === "objection");
    for (const n of notes) {
      const src = `note:${n.id}`, offer = bySource.get(src) || null, ours = n.by !== "them";
      let status, advice;
      if (n.ruling === "pending") { status = "needs-ruling"; advice = "Ask the judge to rule. An objection left without a ruling may not be preserved."; }
      else if (ours && n.ruling === "overruled") { status = "preserved"; advice = "Preserved if it was made right away and gave the ground. If the judge ruled definitively, you don't need to object again."; }
      else if (ours && n.ruling === "sustained") { status = "curative"; advice = "If the jury already heard the answer, ask to strike it and for an instruction to disregard."; }
      else if (!ours && n.ruling === "sustained") {
        status = offer && (offer.answer || offer.exhibit) ? "proffered" : "needs-proffer";
        advice = status === "proffered" ? "The record shows what the evidence would have been." : "Their objection kept your evidence out. Make an offer of proof (outside the jury's hearing) so the appeal court can see what it was.";
      } else { status = "ok"; advice = "Their objection was overruled: your evidence came in."; }
      out.push({ source: src, day: str(n.day), at: str(n.at), witness: str(n.witness), text: str(n.text), objection: str(n.objection), by: ours ? "us" : "them", ruling: str(n.ruling), status, advice, offerId: offer ? offer.id : "" });
    }
    const L = live();
    for (const x of (L ? L.exhibits(caseData) : [])) {
      if (x.status !== "excluded") continue;
      const src = `exhibit:${x.key}`, offer = bySource.get(src) || null;
      const status = offer && (offer.answer || offer.relevance) ? "proffered" : "needs-proffer";
      out.push({ source: src, day: str(x.latest).slice(0, 10), at: str(x.latest), witness: "", text: `Exhibit ${x.label} excluded`,
        objection: "", by: "them", ruling: "excluded", exhibit: x.label, status,
        advice: status === "proffered" ? "The exhibit and why it should have come in are on the record." : "Ask that the exhibit be marked and kept with the record, and say what it shows and why it's admissible.", offerId: offer ? offer.id : "" });
    }
    return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }
  function counts(caseData) {
    const c = {};
    for (const r of review(caseData)) c[r.status] = (c[r.status] || 0) + 1;
    return c;
  }

  /** Starts an offer from a review row (an excluded answer or exhibit), or returns the one already started. */
  function startFrom(caseData, source) {
    const r = review(caseData).find(x => x.source === source);
    if (!r) return { error: "That ruling isn't in the trial log." };
    return add(caseData, { source, witness: r.witness, kind: r.exhibit ? "exhibit" : "testimony", exhibit: r.exhibit || "", day: r.day });
  }

  function warnings(caseData, id) {
    const o = find(caseData, id), out = [];
    if (!o) return out;
    if (o.kind === "testimony" && !o.question) out.push("Write the question that was blocked.");
    if (o.kind === "exhibit" && !o.exhibit) out.push("Name the exhibit, and ask that it be marked and kept with the record even though it wasn't admitted.");
    if (!o.answer) out.push(o.kind === "exhibit" ? "Say what the exhibit shows." : "Say what the witness would have answered. Specific beats general: the court needs the substance.");
    if (!o.relevance) out.push("Say which issue it goes to (why it matters).");
    if (!o.admissible) out.push("Answer their objection: why it's admissible (for example, not offered for its truth; an exception applies).");
    if (!o.madeOn) out.push("Make it before the witness leaves the stand or the evidence closes, outside the jury's hearing, and note the date.");
    out.push("This is information, not legal advice.");
    return out;
  }

  function scriptText(caseData, id) {
    const o = find(caseData, id);
    if (!o) return "";
    const who = o.witness ? nameOf(caseData, o.witness) : "the witness";
    const lines = ["Your Honor, may I make an offer of proof, outside the jury's hearing?"];
    if (o.kind === "exhibit") lines.push(`I ask that Exhibit ${o.exhibit || "[number]"} be marked and kept with the record. It shows ${clause(o.answer) || "[what it shows]"}.`);
    else lines.push(`If ${who} were allowed to answer the question${o.question ? `, "${o.question}"` : ""}, ${who} would testify that ${clause(o.answer) || "[the answer]"}.`);
    if (o.relevance) lines.push(`It goes to ${clause(o.relevance)}.`);
    if (o.admissible) lines.push(`It's admissible because ${clause(o.admissible)}.`);
    lines.push("Thank you, Your Honor.");
    return lines.join("\n");
  }
  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;
  function proffHtml(caseData, id, { law = "US", party = "Plaintiff", name = "[Name]" } = {}) {
    const o = find(caseData, id);
    if (!o) return "";
    const who = o.witness ? nameOf(caseData, o.witness) : "the witness";
    return [
      para(`Under ${esc(rule(law))}, ${esc(party)} makes this offer of proof as to evidence excluded at trial${o.day ? ` on ${esc(o.day)}` : ""}.`),
      o.kind === "exhibit"
        ? para(`${esc(party)} offered Exhibit ${esc(o.exhibit || "[number]")}, which the Court excluded. The exhibit shows ${esc(clause(o.answer) || "[what it shows]")}. ${esc(party)} asks that the exhibit be made part of the record.`)
        : para(`${esc(party)} asked ${esc(who)}${o.question ? `: "${esc(o.question)}"` : " a question"}. The Court sustained an objection. Had ${esc(who)} been permitted to answer, ${esc(who)} would have testified that ${esc(clause(o.answer) || "[the answer]")}.`),
      o.relevance ? para(`This evidence is relevant because it goes to ${esc(clause(o.relevance))}.`) : "",
      o.admissible ? para(`It is admissible because ${esc(clause(o.admissible))}.`) : "",
      para(`${esc(party)} makes this offer to preserve the issue for appeal.`),
      `<p>${esc(name)}<br>${esc(party)}</p>`
    ].join("");
  }

  return { KINDS, HOW, STATUS, rule, state, find, add, edit, remove, review, counts, startFrom, warnings, scriptText, proffHtml };
});
