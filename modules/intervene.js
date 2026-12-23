// Join the case from outside (issue #684): a motion to intervene. Federal: Fed. R. Civ. P. 24(a)(2) (as of right: an
// interest in the subject of the action that the case may impair, not adequately represented by the parties),
// 24(b)(1)(B) (by permission: a claim or defense sharing a common question of law or fact), 24(c) (the motion states
// the grounds and comes with a pleading setting out the claim or defense). Georgia: O.C.G.A. § 9-11-24(a), (b), (c).
// Every motion must be timely. Pure logic shared with the tests.
//
//   caseData.intervene = { kind: "right"|"permission"|"both", movant, interest, impairment, inadequacy, common,
//                          learnedOn, stage, pleading, filedOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Intervene = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const RULES = {
    US: { right: "Fed. R. Civ. P. 24(a)(2)", permission: "Fed. R. Civ. P. 24(b)(1)(B)", pleading: "Fed. R. Civ. P. 24(c)" },
    GA: { right: "O.C.G.A. § 9-11-24(a)", permission: "O.C.G.A. § 9-11-24(b)", pleading: "O.C.G.A. § 9-11-24(c)" }
  };
  const law = l => RULES[str(l).toUpperCase()] || { right: "your court's rule on intervention as of right", permission: "your court's rule on permissive intervention", pleading: "your court's rule on intervention" };
  const KINDS = { right: "As of right (my interest is at stake and no party protects it)", permission: "By permission (I share a common question with the case)", both: "Both, in the alternative" };
  const STAGES = ["Just filed", "Pleadings", "Discovery", "Dispositive motions", "Trial", "After judgment"];
  const FIELDS = ["movant", "interest", "impairment", "inadequacy", "common", "pleading"];

  function state(caseData) {
    const v = caseData.intervene && typeof caseData.intervene === "object" ? caseData.intervene : (caseData.intervene = {});
    if (!KINDS[v.kind]) v.kind = "both";
    return v;
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if ("kind" in f) v.kind = KINDS[f.kind] ? f.kind : "both";
    for (const k of FIELDS) if (k in f) v[k] = str(f[k]).trim().slice(0, 4000);
    for (const k of ["learnedOn", "filedOn"]) if (k in f) v[k] = iso(f[k]);
    if ("stage" in f) v.stage = STAGES.includes(str(f.stage)) ? str(f.stage) : "";
    return v;
  }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const v = state(caseData), rule = law(l), out = [], right = v.kind !== "permission", perm = v.kind !== "right";
    if (!v.movant) out.push("Name who is asking to join.");
    if (right) {
      if (!v.interest) out.push("Describe the interest at stake (property, a contract, money, a right) and how it relates to what the case is about.");
      if (!v.impairment) out.push("Explain how a ruling in the case could harm that interest as a practical matter.");
      if (!v.inadequacy) out.push("Explain why no party already protects it. Courts presume a party with the same goal is adequate; point to a different goal, a conflict, or a sign they won't press the point.");
    }
    if (perm && !v.common) out.push("State the question of law or fact your claim or defense shares with the case.");
    if (!v.pleading) out.push(`Attach the pleading you'd file (a complaint or an answer in intervention). The motion needs it (${rule.pleading}).`);
    const days = v.learnedOn ? daysBetween(v.learnedOn, v.filedOn || today) : 0;
    if (days > 120) out.push(`${days} days have passed since you learned of the case. Explain the delay; timeliness weighs how long you knew, and the harm to the parties from waiting.`);
    if (v.stage === "Trial" || v.stage === "After judgment") out.push(`The case is at ${v.stage.toLowerCase()}. Intervention this late is rarely allowed, except for a narrow purpose such as appealing when no party will.`);
    else if (v.stage === "Dispositive motions") out.push("The case is well along. Say how joining now won't delay it (for example, no new discovery).");
    return out;
  }

  function motionHtml(caseData, { law: l = "US" } = {}) {
    const v = state(caseData), rule = law(l), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const who = esc(v.movant) || "[Movant]";
    const basis = v.kind === "right" ? esc(rule.right) : v.kind === "permission" ? esc(rule.permission) : `${esc(rule.right)} or, in the alternative, ${esc(rule.permission)}`;
    const out = [p(`${who} moves to intervene in this action under ${basis}.`)];
    if (v.kind !== "permission") {
      out.push(p(`<strong>Interest.</strong> ${esc(v.interest) || "[the interest]"}`));
      out.push(p(`<strong>Impairment.</strong> ${esc(v.impairment) || "[how the case may impair it]"}`));
      out.push(p(`<strong>Inadequate representation.</strong> ${esc(v.inadequacy) || "[why no party protects it]"}`));
    }
    if (v.kind !== "right") out.push(p(`<strong>Common question.</strong> ${esc(v.common) || "[the common question of law or fact]"} Allowing intervention will not unduly delay or prejudice the original parties.`));
    out.push(p(`<strong>Timeliness.</strong> ${who} ${v.learnedOn ? "learned of this action recently and" : ""} moves promptly${v.stage ? `, with the case at the ${esc(v.stage.toLowerCase())} stage` : ""}. No party will be prejudiced.`));
    out.push(p(`As ${esc(rule.pleading)} requires, the proposed pleading is attached${v.pleading ? `: ${esc(v.pleading.split("\n")[0].slice(0, 200))}` : ""}.`));
    out.push(p(`${who} asks the Court to grant leave to intervene and to direct the clerk to file the attached pleading.`));
    return out.join("");
  }

  return { RULES, KINDS, STAGES, state, set, warnings, motionHtml };
});
