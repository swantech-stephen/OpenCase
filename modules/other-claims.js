// Claims against others (#692, #693): a third-party complaint bringing in someone who isn't a party but may owe us
// for all or part of what we're sued for (Fed. R. Civ. P. 14; O.C.G.A. § 9-11-14), and a cross-claim against a
// co-party from the same events (Fed. R. Civ. P. 13(g); O.C.G.A. § 9-11-13(g)). Records each claim, warns when it
// doesn't fit the rule or needs the court's leave, drafts the pleading (and the motion for leave), and puts the
// no-leave deadline on Deadlines. Pure logic shared with the tests; the window is open-other-claims.js.
//   caseData.otherClaims = { answerServedOn, items: [{ id, kind, against, basis, facts, relief, filedOn }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OtherClaims = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const newId = () => `oc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const RULES = {
    US: { third: "Fed. R. Civ. P. 14(a)(1)", cross: "Fed. R. Civ. P. 13(g)", days: 14, serve: "Fed. R. Civ. P. 4(m)" },
    GA: { third: "O.C.G.A. § 9-11-14(a)", cross: "O.C.G.A. § 9-11-13(g)", days: 10, serve: "O.C.G.A. § 9-11-4" }
  };
  const law = l => RULES[str(l).toUpperCase()] || { third: "your court's third-party practice rule", cross: "your court's cross-claim rule", days: 0, serve: "your court's service rule" };
  const KINDS = { "third-party": "Bring in someone new who may owe us (third-party complaint)", "cross-claim": "A claim against a co-party (cross-claim)" };
  const BASES = {
    indemnity: "They promised to cover this kind of loss (indemnity)",
    contribution: "They share the blame and should pay their share (contribution)",
    warranty: "They sold or supplied what failed (warranty)",
    subrogation: "We paid for their wrong and step into the claim (subrogation)",
    "same-events": "A claim of our own from the same events",
    "solely-them": "It was them, not us"
  };

  function state(caseData) {
    const v = caseData.otherClaims && typeof caseData.otherClaims === "object" ? caseData.otherClaims : (caseData.otherClaims = {});
    if (!Array.isArray(v.items)) v.items = [];
    return v;
  }
  function setAnswerServed(caseData, d) { state(caseData).answerServedOn = iso(d); return state(caseData); }
  function add(caseData, f = {}) {
    const kind = KINDS[f.kind] ? f.kind : "", against = str(f.against);
    if (!kind) return { error: "Pick third-party complaint or cross-claim." };
    if (!against) return { error: "Name who the claim is against." };
    if (!BASES[f.basis]) return { error: "Pick the basis for the claim." };
    const item = { id: newId(), kind, against: against.slice(0, 200), basis: f.basis, facts: str(f.facts).slice(0, 4000), relief: str(f.relief).slice(0, 1000), filedOn: iso(f.filedOn) };
    state(caseData).items.push(item);
    return { item };
  }
  function update(caseData, id, f = {}) {
    const item = state(caseData).items.find(x => x.id === id);
    if (!item) return { error: "No such claim." };
    for (const k of ["facts", "relief", "against"]) if (k in f) item[k] = str(f[k]).slice(0, 4000);
    if ("filedOn" in f) item.filedOn = iso(f.filedOn);
    if (BASES[f.basis]) item.basis = f.basis;
    return { item };
  }
  function remove(caseData, id) { const v = state(caseData); v.items = v.items.filter(x => x.id !== id); return v; }

  /** The last day to file a third-party complaint without the court's leave, or "" when unknown. */
  function noLeaveBy(caseData, { law: l = "US" } = {}) {
    const r = law(l), d = iso(state(caseData).answerServedOn);
    return d && r.days ? addDays(d, r.days) : "";
  }
  const needsLeave = (caseData, item, opts = {}) => {
    if (item.kind !== "third-party") return false;
    const by = noLeaveBy(caseData, opts), when = item.filedOn || opts.today || todayIso();
    return !!by && when > by;
  };

  function warnings(caseData, item, { law: l = "US", today = todayIso(), parties = [] } = {}) {
    const r = law(l), out = [];
    if (item.kind === "third-party") {
      if (item.basis === "solely-them") out.push("A third-party complaint is for someone who must pay us back if we lose. \"It was them, not us\" is a defense to raise in the answer, not a third-party claim.");
      if (item.basis === "same-events") out.push("A third-party claim must be that they are liable to us for all or part of the claim against us. A separate claim against them can be added only alongside that.");
      if (parties.some(p => p && item.against && p.toLowerCase() === item.against.toLowerCase())) out.push(`${item.against} is already a party. Use a cross-claim (co-party) or a counterclaim (opposing party).`);
      const by = noLeaveBy(caseData, { law: l });
      if (!state(caseData).answerServedOn) out.push(`Enter when the answer was served: without the court's leave, a third-party complaint must be filed within ${r.days || "the court's"} days after it (${r.third}).`);
      else if (needsLeave(caseData, item, { law: l, today })) out.push(`The ${r.days}-day window after the answer closed on ${by}. File a motion for leave with the third-party complaint attached.`);
      out.push(`Serve ${item.against || "them"} with a summons and the third-party complaint (${r.serve}), with copies of all pleadings filed so far.`);
    } else {
      if (item.basis === "solely-them") out.push("\"It was them, not us\" is a defense. A cross-claim needs a claim of our own: they owe us for all or part of what we're sued for, or for our own loss from the same events.");
      if (parties.length && item.against && !parties.some(p => p && p.toLowerCase() === item.against.toLowerCase())) out.push(`${item.against} isn't listed as a party. A cross-claim is only against a co-party; someone new comes in by third-party complaint.`);
      out.push(`A cross-claim must arise from the same events or property as the case (${r.cross}). It's optional: skipping it doesn't lose the claim.`);
    }
    if (!item.facts) out.push("Describe the facts that make them liable.");
    return out;
  }

  function pleadingHtml(caseData, item, { law: l = "US", us = "Defendant" } = {}) {
    const r = law(l), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const role = item.kind === "third-party" ? ["Third-Party Plaintiff", "Third-Party Defendant"] : ["Cross-Claimant", "Cross-Defendant"];
    const basisText = {
      indemnity: `${esc(item.against)} agreed to indemnify ${esc(us)} against claims of this kind and is liable to ${esc(us)} for any amount ${esc(us)} is found to owe`,
      contribution: `${esc(item.against)} caused or contributed to the harm alleged and is liable to ${esc(us)} for its share of any amount ${esc(us)} is found to owe`,
      warranty: `${esc(item.against)} supplied the goods or work at issue under a warranty that was breached and is liable to ${esc(us)} for any amount ${esc(us)} is found to owe`,
      subrogation: `${esc(us)} is entitled to recover from ${esc(item.against)} any amount it pays on a liability that ${esc(item.against)} caused`,
      "same-events": `${esc(us)} has a claim against ${esc(item.against)} arising from the same transaction or occurrence that is the subject of this action`,
      "solely-them": `[state the claim ${esc(us)} has against ${esc(item.against)}]`
    }[item.basis];
    return [
      p(`${esc(us)}, as ${role[0]}, asserts this ${item.kind === "third-party" ? "third-party complaint" : "cross-claim"} against ${esc(item.against)}, ${role[1]}, under ${esc(item.kind === "third-party" ? r.third : r.cross)}.`),
      p(`1. ${esc(item.against)} ${item.kind === "third-party" ? "is not a party to the original action and" : "is a party to this action and"} is subject to the jurisdiction of this Court.`),
      p(`2. ${item.facts ? esc(item.facts) : "[The facts]"}`),
      p(`3. Because of these facts, ${basisText}.`),
      p(`WHEREFORE, ${esc(us)} asks for judgment against ${esc(item.against)} ${item.relief ? esc(item.relief) : `for all or part of any amount ${esc(us)} is adjudged to owe in this action`}, with costs.`)
    ].join("");
  }
  function leaveMotionHtml(caseData, item, { law: l = "US", us = "Defendant" } = {}) {
    const r = law(l), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    return [
      p(`${esc(us)} moves for leave to file the attached third-party complaint against ${esc(item.against)} under ${esc(r.third)}.`),
      p(`${esc(item.against)} may be liable to ${esc(us)} for all or part of the claim against it. Adding the claim now lets the Court decide related liability in one proceeding and will not unduly delay the case or prejudice any party.`),
      p(`${esc(us)} asks the Court to grant leave and direct the clerk to issue a summons to ${esc(item.against)}.`)
    ].join("");
  }

  function deadlineEntries(caseData, { law: l = "US" } = {}) {
    const v = caseData.otherClaims;
    if (!v || typeof v !== "object" || !Array.isArray(v.items)) return [];
    const open = v.items.filter(x => x.kind === "third-party" && !x.filedOn);
    const by = noLeaveBy(caseData, { law: l });
    if (!open.length || !by) return [];
    return [{ id: "third-party-no-leave", type: "event", kind: "pleading", title: `Third-party complaint without leave (${open.map(x => x.against).join(", ")})`,
      due: by, rule: law(l).third, steps: ["File the third-party complaint and have a summons issued.", "After this date, a motion for leave is needed."],
      servedOn: v.answerServedOn, method: "", count: open.length, done: false }];
  }

  return { RULES, KINDS, BASES, state, setAnswerServed, add, update, remove, noLeaveBy, needsLeave, warnings, pleadingHtml, leaveMotionHtml, deadlineEntries };
});
