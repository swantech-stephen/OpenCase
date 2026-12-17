// Verdict form builder (#695): builds the questions the jury answers from the counts, their elements and the damages
// table, in the form a party proposes before trial: a general verdict (who wins each claim), a general verdict with
// questions (Fed. R. Civ. P. 49(b)), or a special verdict that asks about each element (Rule 49(a)). Adds damages per
// claim or in total, fault percentages for comparing or apportioning fault, and the punitive-damages finding. Warns
// about gaps and answers that could contradict each other. Pure logic shared with the tests; the window is
// open-verdict-form.js. Builds on jury-instructions.js, which the quick "Verdict form" draft also uses.
//   caseData.verdictForm = { kind, damagesBy, fault, faultParties: [], punitive, counterclaims }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VerdictForm = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const JI = () => (isNode ? require("./jury-instructions") : self.JuryInstructions);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const KINDS = {
    general: "General verdict: who wins each claim",
    questions: "General verdict with written questions on key facts",
    special: "Special verdict: a question on each element"
  };
  const DAMAGES_BY = { claim: "Damages for each claim", total: "One damages question for all claims" };
  const DEFAULTS = { kind: "general", damagesBy: "total", fault: false, faultParties: [], punitive: false, counterclaims: true, keyFacts: [] };

  function state(caseData) {
    const v = caseData.verdictForm && typeof caseData.verdictForm === "object" ? caseData.verdictForm : {};
    const out = { ...DEFAULTS, ...v };
    if (!KINDS[out.kind]) out.kind = "general";
    if (!DAMAGES_BY[out.damagesBy]) out.damagesBy = "total";
    out.faultParties = (Array.isArray(out.faultParties) ? out.faultParties : []).map(str).filter(Boolean).slice(0, 12);
    out.keyFacts = (Array.isArray(out.keyFacts) ? out.keyFacts : []).map(str).filter(Boolean).slice(0, 20);
    out.fault = !!out.fault; out.punitive = !!out.punitive; out.counterclaims = out.counterclaims !== false;
    return out;
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (KINDS[f.kind]) v.kind = f.kind;
    if (DAMAGES_BY[f.damagesBy]) v.damagesBy = f.damagesBy;
    for (const k of ["fault", "punitive", "counterclaims"]) if (k in f) v[k] = f[k] === true || f[k] === "true" || f[k] === "on";
    for (const k of ["faultParties", "keyFacts"]) if (k in f) v[k] = (Array.isArray(f[k]) ? f[k] : str(f[k]).split(/\n+/)).map(str).filter(Boolean).slice(0, k === "keyFacts" ? 20 : 12);
    caseData.verdictForm = v;
    return v;
  }

  /**
   * The questions, numbered: [{ n, text, answer: "yesno"|"party"|"amount"|"percent"|"lines", lines?, skip? }]
   * names: { PLAINTIFF, DEFENDANT } for the party names.
   */
  function build(caseData, { names = { PLAINTIFF: "Plaintiff", DEFENDANT: "Defendant" } } = {}) {
    const v = state(caseData), claims = JI().claims(caseData).filter(c => v.counterclaims || c.side !== "DEFENDANT");
    const categories = JI().verdict(caseData).damages;
    const other = s => (s === "DEFENDANT" ? "PLAINTIFF" : "DEFENDANT");
    const out = [];
    let n = 0;
    const q = x => { out.push({ n: ++n, ...x }); return n; };
    const liability = [];
    for (const c of claims) {
      const who = names[c.side], against = names[other(c.side)];
      if (v.kind === "special" && c.elements.length) {
        const first = n + 1;
        c.elements.forEach((e, i) => q({ claim: c.label, text: `${c.label} (${c.title}): Did ${who} prove by a preponderance of the evidence that ${e.replace(/\.$/, "")}?`, answer: "yesno",
          skip: i < c.elements.length - 1 ? `If you answered "No," do not answer the remaining questions on ${c.label}.` : "" }));
        liability.push({ claim: c, from: first, to: n, side: c.side });
      } else {
        const k = q({ claim: c.label, text: `${c.label} (${c.title}): On this claim, do you find for ${who} or for ${against}?`, answer: "party", parties: [who, against] });
        liability.push({ claim: c, from: k, to: k, side: c.side });
      }
      if (v.damagesBy === "claim") q({ claim: c.label, text: `If you found for ${who} on ${c.label}, what amount of damages, if any, do you award ${who} on that claim?`, answer: v.kind === "special" || categories.length < 2 ? "amount" : "lines", lines: categories });
    }
    if (v.kind === "questions") v.keyFacts.forEach(f => q({ text: `${f.replace(/\?*$/, "")}?`, answer: "yesno" }));
    const forUs = liability.filter(l => l.side === "PLAINTIFF");
    if (v.damagesBy === "total" && forUs.length) q({ text: `If you found for ${names.PLAINTIFF} on any claim, state the damages, if any, you award ${names.PLAINTIFF}:`, answer: "lines", lines: categories });
    if (v.damagesBy === "total" && liability.some(l => l.side === "DEFENDANT")) q({ text: `If you found for ${names.DEFENDANT} on any counterclaim, state the damages, if any, you award ${names.DEFENDANT}:`, answer: "lines", lines: categories });
    if (v.fault) {
      const parties = v.faultParties.length ? v.faultParties : [names.PLAINTIFF, names.DEFENDANT];
      q({ text: "What percentage of fault for the harm, if any, do you assign to each of the following? The percentages must total 100%.", answer: "percent", lines: parties });
    }
    if (v.punitive) {
      q({ text: `Did ${names.PLAINTIFF} prove by clear and convincing evidence that ${names.DEFENDANT}'s conduct showed willful misconduct, malice, fraud, wantonness, oppression, or an entire want of care showing conscious indifference to the consequences?`, answer: "yesno",
        skip: "If you answered \"Yes,\" the amount of punitive damages will be decided after further evidence and instructions." });
    }
    return out;
  }

  function warnings(caseData, opts = {}) {
    const v = state(caseData), claims = JI().claims(caseData), out = [];
    if (!claims.length) { out.push("Add the claims (counts) first; the form asks one question per claim."); return out; }
    if (v.kind === "special") { const bare = claims.filter(c => !c.elements.length); if (bare.length) out.push(`A special verdict asks about each element, but ${bare.map(c => c.label).join(", ")} ${bare.length > 1 ? "have" : "has"} no elements on the case board. Add them, or those claims get one question.`); }
    if (v.kind === "questions" && !v.keyFacts.length) out.push("Add the key fact questions you want the jury to answer alongside the verdict.");
    if (v.kind === "questions" && v.keyFacts.length > 5) out.push("Many written questions make it likelier that an answer contradicts the verdict, which can mean a new trial (Rule 49(b)(3), (4)). Keep only the ones that matter.");
    if (!JI().verdict(caseData).damages.length || (JI().verdict(caseData).damages.length === 1 && JI().verdict(caseData).damages[0] === "Damages")) out.push("Fill in the damages table so the form lists each kind of damages separately.");
    if (v.damagesBy === "claim" && claims.length > 1) out.push("Asking for damages on each claim invites a double recovery for the same harm. The judge can reduce it, but consider adding: \"Do not award the same damages more than once.\"");
    if (v.fault && v.faultParties.length === 1) out.push("Fault is compared among two or more people. List everyone the jury may assign fault to, including non-parties if your state allows it (Georgia: O.C.G.A. § 51-12-33).");
    if (v.punitive && !(caseData.counts || []).some(c => /punitive/i.test(`${c && c.title} ${c && c.description}`))) out.push("Punitive damages usually must be asked for in the complaint. Check that your pleading asks for them.");
    out.push("Compare the form with the jury instructions so every question matches an instruction, and object on the record to the other side's form if it differs.");
    return out;
  }

  function html(caseData, opts = {}) {
    const qs = build(caseData, opts), p = (t, s = "") => `<p style="margin: 0 0 6pt;${s}">${t}</p>`;
    const blank = "______________";
    const answer = x => {
      if (x.answer === "yesno") return p("______ Yes &nbsp;&nbsp; ______ No", " margin-left: 36pt;");
      if (x.answer === "party") return x.parties.map(name => p(`______ For ${esc(name)}`, " margin-left: 36pt;")).join("");
      if (x.answer === "amount") return p(`$${blank}`, " margin-left: 36pt;");
      if (x.answer === "percent") return `<table style="margin-left: 36pt; border-collapse: collapse;">${x.lines.map(l => `<tr><td style="padding: 2pt 12pt 2pt 0;">${esc(l)}</td><td>_______ %</td></tr>`).join("")}<tr><td style="padding: 2pt 12pt 2pt 0;"><strong>Total</strong></td><td>100 %</td></tr></table>`;
      return `<table style="margin-left: 36pt; border-collapse: collapse;">${x.lines.map(l => `<tr><td style="padding: 2pt 12pt 2pt 0;">${esc(l)}</td><td>$${blank}</td></tr>`).join("")}<tr><td style="padding: 2pt 12pt 2pt 0;"><strong>Total</strong></td><td>$${blank}</td></tr></table>`;
    };
    return [p("We, the jury, answer the questions submitted to us as follows:"),
      ...qs.map(x => `<div style="margin-top: 12pt;">${p(`<strong>${x.n}.</strong> ${esc(x.text)}`)}${answer(x)}${x.skip ? p(`<em>${esc(x.skip)}</em>`, " margin-left: 36pt;") : ""}</div>`),
      p("SO SAY WE ALL, this ____ day of ______________, 20___.", " margin-top: 24pt;"), p("______________________________<br>Foreperson", " margin-top: 24pt;")].join("");
  }

  return { KINDS, DAMAGES_BY, state, set, build, warnings, html };
});
