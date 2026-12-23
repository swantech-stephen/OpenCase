// Judgment as a matter of law at trial, and renewing it after the verdict (#734). A motion after the verdict (Fed. R.
// Civ. P. 50(b), within 28 days of the judgment; Georgia's judgment notwithstanding the verdict, O.C.G.A. § 9-11-50(b),
// within 30 days) may only raise grounds that were raised before the case went to the jury (Rule 50(a); Georgia's
// motion for directed verdict, § 9-11-50(a)). Suggests grounds from the proof chart (for a defendant: the plaintiff's
// elements with no evidence; for a plaintiff: elements the other side admitted), tracks when each ground was raised,
// limits the renewed motion to those, and drafts a short script for court, the written motion and the renewed motion
// (optionally with a new trial in the alternative). Pure logic shared with the tests; the window is open-matter-of-law.js.
//   caseData.matterOfLaw = { grounds: [{ id "G1", elementId, text, why, cite, raisedOn, raisedAgainOn }], judgmentOn, renewedOn, newTrial, outcome }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MatterOfLaw = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const board = () => (isNode ? require("./case-board") : self.CaseBoard);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const Dates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const roll = d => { const D = Dates(); return d && D && D.rollToCourtDay ? D.rollToCourtDay(d).date : d; };
  const isGA = law => str(law).toUpperCase() === "GA";

  const OUTCOMES = { "": "Not decided yet", granted: "Granted", partial: "Granted in part", denied: "Denied", newTrial: "New trial granted" };

  function names(law) {
    return isGA(law)
      ? { first: "motion for directed verdict", firstRule: "O.C.G.A. § 9-11-50(a)", renewed: "motion for judgment notwithstanding the verdict", renewedRule: "O.C.G.A. § 9-11-50(b)", days: 30, newTrial: "O.C.G.A. § 5-5-40" }
      : { first: "motion for judgment as a matter of law", firstRule: "Fed. R. Civ. P. 50(a)", renewed: "renewed motion for judgment as a matter of law", renewedRule: "Fed. R. Civ. P. 50(b)", days: 28, newTrial: "Fed. R. Civ. P. 59" };
  }

  const cleanGround = g => ({ id: str(g.id), elementId: str(g.elementId).slice(0, 100), text: str(g.text).slice(0, 1000), why: str(g.why).slice(0, 2000),
    cite: str(g.cite).slice(0, 300), raisedOn: iso(g.raisedOn), raisedAgainOn: iso(g.raisedAgainOn) });
  /** Read-only: never adds caseData.matterOfLaw just by looking. */
  function state(caseData) {
    const v = caseData && caseData.matterOfLaw && typeof caseData.matterOfLaw === "object" ? caseData.matterOfLaw : {};
    return { grounds: (Array.isArray(v.grounds) ? v.grounds : []).filter(g => g && g.id).map(cleanGround), judgmentOn: iso(v.judgmentOn), renewedOn: iso(v.renewedOn),
      newTrial: !!v.newTrial, outcome: OUTCOMES[v.outcome] != null ? v.outcome || "" : "" };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    for (const k of ["judgmentOn", "renewedOn"]) if (k in f) v[k] = iso(f[k]);
    if ("newTrial" in f) v.newTrial = !!f.newTrial && f.newTrial !== "false";
    if ("outcome" in f && OUTCOMES[f.outcome] != null) v.outcome = f.outcome;
    caseData.matterOfLaw = v;
    return v;
  }
  function addGround(caseData, fields = {}) {
    const v = state(caseData);
    if (!str(fields.text)) return { error: "Say what the ground is: which element or issue has no evidence." };
    if (fields.elementId && v.grounds.some(g => g.elementId === fields.elementId)) return { ground: v.grounds.find(g => g.elementId === fields.elementId), existing: true };
    const n = v.grounds.reduce((m, g) => Math.max(m, Number(g.id.replace(/\D/g, "")) || 0), 0) + 1;
    const ground = cleanGround({ ...fields, id: `G${n}` });
    v.grounds.push(ground);
    caseData.matterOfLaw = v;
    return { ground };
  }
  function setGround(caseData, id, fields = {}) {
    const v = state(caseData), i = v.grounds.findIndex(g => g.id === id);
    if (i < 0) return { error: `No ground ${id}.` };
    v.grounds[i] = cleanGround({ ...v.grounds[i], ...fields, id, elementId: v.grounds[i].elementId });
    caseData.matterOfLaw = v;
    return { ground: v.grounds[i] };
  }
  function removeGround(caseData, id) { const v = state(caseData); v.grounds = v.grounds.filter(g => g.id !== id); caseData.matterOfLaw = v; return v; }

  /**
   * Grounds the proof chart suggests. A defendant: the plaintiff's elements with nothing proving them (strong) or only
   * disputed proof (weaker: a dispute usually goes to the jury). A plaintiff: elements the other side admitted.
   */
  function suggestions(caseData) {
    const B = board(), P = side();
    if (!B) return [];
    const weAre = P ? str(P.ourSide(caseData && caseData.partyRole)).toLowerCase() : "plaintiff";
    const taken = new Set(state(caseData).grounds.map(g => g.elementId).filter(Boolean));
    const out = [];
    for (const count of B.proofChart(caseData)) for (const el of count.elements) {
      if (taken.has(el.id)) continue;
      const tag = `${count.label}${count.title ? ` (${count.title})` : ""}`;
      if (weAre === "defendant" && (el.status === "none" || el.status === "disputed"))
        out.push({ elementId: el.id, text: `${tag}: no legally sufficient evidence that ${el.text}`, strength: el.status === "none" ? "strong" : "weak",
          note: el.status === "none" ? "Nothing in the case proves this element." : "There is evidence both ways; a judge usually leaves a real dispute to the jury." });
      if (weAre === "plaintiff" && el.status === "admitted")
        out.push({ elementId: el.id, text: `${tag}: ${el.text} is admitted`, strength: "strong", note: `Admitted: ${el.admissions.slice(0, 2).join("; ")}` });
    }
    return out;
  }

  function renewBy(caseData, { law = "US" } = {}) {
    const v = state(caseData);
    return v.judgmentOn ? roll(addDays(v.judgmentOn, names(law).days)) : "";
  }
  /** The grounds that can be renewed after the verdict: only those raised before the case went to the jury. */
  const renewable = caseData => state(caseData).grounds.filter(g => g.raisedOn || g.raisedAgainOn);

  function warnings(caseData, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const v = state(caseData), N = names(law), out = [], by = renewBy(caseData, { law });
    if (!v.grounds.length) out.push("Add the grounds: each element or issue the other side has no real evidence for.");
    for (const g of v.grounds) if (!g.why) out.push(`Say why there's no evidence for "${g.text.slice(0, 60)}" (what's missing from their case).`);
    const notRaised = v.grounds.filter(g => !g.raisedOn && !g.raisedAgainOn);
    if (notRaised.length && !v.judgmentOn) out.push(`Make the ${N.first} before the case goes to the jury (${N.firstRule}): usually when the other side rests, and again at the close of all the evidence. Note the date for each ground.`);
    if (notRaised.length && v.judgmentOn) out.push(`${notRaised.length} ground${notRaised.length === 1 ? " wasn't" : "s weren't"} raised before the verdict, so ${notRaised.length === 1 ? "it" : "they"} can't be in the ${N.renewed}.`);
    if (v.grounds.some(g => g.raisedOn && !g.raisedAgainOn) && !v.judgmentOn) out.push("Raise it again at the close of all the evidence, so it isn't lost if the other side put on more proof after your first motion.");
    if (by && !v.renewedOn) out.push(today > by ? `The ${N.renewed} was due by ${by}.${isGA(law) ? "" : " This deadline can't be extended (Rule 6(b)(2))."}` : `File the ${N.renewed} by ${by}${isGA(law) ? "" : " (it can't be extended)"}; you can ask for a new trial in the alternative (${N.newTrial}).`);
    out.push("This is information, not legal advice.");
    return out;
  }

  function scriptText(caseData, { law = "US", party = "Plaintiff", other = "the other side" } = {}) {
    const v = state(caseData), N = names(law);
    const lines = [`Your Honor, outside the jury's presence, ${party} moves for ${isGA(law) ? "a directed verdict" : "judgment as a matter of law"} under ${N.firstRule}. A reasonable jury would not have a legally sufficient evidentiary basis to find for ${other} on these points:`];
    v.grounds.forEach((g, i) => lines.push(`${i + 1}. ${g.text}${g.why ? `. ${g.why.replace(/\.$/, "")}` : ""}.`));
    lines.push("I ask the Court to grant the motion, and I renew it at the close of all the evidence.");
    return lines.join("\n");
  }
  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;
  function motionHtml(caseData, { law = "US", party = "Plaintiff", name = "[Name]", other = "the other side", renewed = false } = {}) {
    const v = state(caseData), N = names(law), grounds = renewed ? renewable(caseData) : v.grounds;
    const out = [
      para(renewed
        ? `${esc(party)} renews its motion and moves for ${isGA(law) ? "judgment notwithstanding the verdict" : "judgment as a matter of law"} under ${esc(N.renewedRule)}${v.newTrial ? `, and in the alternative for a new trial under ${esc(N.newTrial)}` : ""}. Each ground below was raised before the case was submitted to the jury.`
        : `${esc(party)} moves for ${isGA(law) ? "a directed verdict" : "judgment as a matter of law"} under ${esc(N.firstRule)}. ${esc(other)} has been fully heard, and a reasonable jury would not have a legally sufficient evidentiary basis to find for ${esc(other)} on the issues below.`),
      `<p><strong>STANDARD</strong></p>`,
      para("Judgment as a matter of law is proper when there is no legally sufficient evidentiary basis for a reasonable jury to find for the non-moving party on an issue. The Court views the evidence in the light most favorable to the non-moving party, but a mere scintilla of evidence is not enough."),
      `<p><strong>GROUNDS</strong></p>`
    ];
    grounds.forEach((g, i) => out.push(`<p><strong>${i + 1}. ${esc(g.text)}.</strong></p>`, para(`${esc(g.why || "[What is missing from the evidence.]")}${g.cite ? ` (${esc(g.cite)})` : ""}${renewed && (g.raisedOn || g.raisedAgainOn) ? ` This ground was raised on ${esc([g.raisedOn, g.raisedAgainOn].filter(Boolean).join(" and "))}.` : ""}`)));
    if (!grounds.length) out.push(para(renewed ? "[No ground was recorded as raised before the case went to the jury.]" : "[List each ground.]"));
    if (renewed && v.newTrial) out.push(`<p><strong>NEW TRIAL IN THE ALTERNATIVE</strong></p>`, para("If the Court does not enter judgment, the verdict is against the clear weight of the evidence, and a new trial should be granted. [Explain.]"));
    out.push(`<p><strong>CONCLUSION</strong></p>`, para(`${esc(party)} asks the Court to grant this motion${renewed && v.newTrial ? ", or in the alternative to order a new trial" : ""}.`), `<p>${esc(name)}<br>${esc(party)}</p>`);
    return out.join("");
  }

  function deadlineEntries(caseData, { law = "US" } = {}) {
    const raw = caseData && caseData.matterOfLaw;
    if (!raw || typeof raw !== "object") return [];
    const by = renewBy(caseData, { law }), v = state(caseData), N = names(law);
    if (!by || !renewable(caseData).length) return [];
    return [{ id: "jmol-renew", type: "court", kind: "motion", title: `File the ${N.renewed}`, due: by, rule: N.renewedRule,
      steps: ["Only grounds raised before the case went to the jury.", "Add a new trial in the alternative if you want one."], servedOn: v.judgmentOn, method: "", count: 1, done: !!v.renewedOn }];
  }

  return { OUTCOMES, names, state, set, addGround, setGround, removeGround, suggestions, renewBy, renewable, warnings, scriptText, motionHtml, deadlineEntries };
});
