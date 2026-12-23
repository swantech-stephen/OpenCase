// Rule 12 defenses (#713): the seven defenses that can be raised before answering, which are lost if left out of
// the first motion or the answer (Fed. R. Civ. P. 12(g)(2), 12(h)(1); O.C.G.A. § 9-11-12(h)), and the ones that
// survive (failure to state a claim, failure to join a required party, and subject-matter jurisdiction). For the side
// that moves: a checklist with a plain question for each defense and an outline of the motion to dismiss or for
// judgment on the pleadings. For the side that answers the motion: each argument mapped to a response, with a flag
// when amending is the faster fix (Rule 15(a)(1)(B), 21 days). Pure logic shared with the tests; the window is
// open-rule-12.js.
//   caseData.rule12 = { side: "moving"|"responding", vehicle: "motion"|"answer"|"judgment", filedOn, servedOn, amendedOn,
//                       defenses: { key: { applies: "yes"|"no"|"unsure", raised } }, args: [{ ground, text, response, amend }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Rule12 = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const isNode = typeof module === "object" && module.exports;
  const clerk = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const roll = d => { const C = clerk(); return d && C && C.rollToCourtDay ? C.rollToCourtDay(d).date : d; };
  const isGA = law => str(law).toUpperCase() === "GA";

  /** waived: lost if left out of the first Rule 12 motion or the answer. later: how it can still be raised. */
  const DEFENSES = {
    subject: { n: 1, label: "Lack of subject-matter jurisdiction", question: "Is this the wrong kind of court for this case (for example, no federal question and no diversity, or a claim only another court can hear)?", waived: false, later: "any time, even on appeal (Rule 12(h)(3))" },
    personal: { n: 2, label: "Lack of personal jurisdiction", question: "Does the defendant lack enough contact with this state for its courts to rule on them?", waived: true },
    venue: { n: 3, label: "Improper venue", question: "Was the case filed in the wrong county or district?", waived: true },
    process: { n: 4, label: "Insufficient process", question: "Is the summons itself defective (wrong name, no seal, missing information)?", waived: true },
    service: { n: 5, label: "Insufficient service of process", question: "Were the papers delivered the wrong way, to the wrong person, or too late?", waived: true },
    claim: { n: 6, label: "Failure to state a claim", question: "Even if everything in the complaint were true, would the law still give no relief?", waived: false, later: "in the answer, by motion for judgment on the pleadings, or at trial (Rule 12(h)(2))" },
    joinder: { n: 7, label: "Failure to join a required party", question: "Is someone missing from the case without whom the court can't give complete relief (Rule 19)?", waived: false, later: "in the answer, by motion for judgment on the pleadings, or at trial (Rule 12(h)(2))" }
  };
  const APPLIES = { unsure: "Not sure", yes: "Yes", no: "No" };
  const SIDES = { moving: "I'm raising these defenses", responding: "I'm answering their motion to dismiss" };
  const VEHICLES = { motion: "A motion before answering", answer: "In the answer", judgment: "Motion for judgment on the pleadings (after the answer)" };

  function state(caseData) {
    const v = caseData && caseData.rule12 && typeof caseData.rule12 === "object" ? caseData.rule12 : {};
    const d = v.defenses && typeof v.defenses === "object" ? v.defenses : {};
    return { side: SIDES[v.side] ? v.side : "moving", vehicle: VEHICLES[v.vehicle] ? v.vehicle : "motion", filedOn: iso(v.filedOn), servedOn: iso(v.servedOn), amendedOn: iso(v.amendedOn),
      defenses: Object.fromEntries(Object.keys(DEFENSES).map(k => [k, { applies: APPLIES[d[k] && d[k].applies] ? d[k].applies : "unsure", raised: !!(d[k] && d[k].raised) }])),
      args: (Array.isArray(v.args) ? v.args : []).filter(a => a && str(a.text)).map(a => ({ ground: DEFENSES[a.ground] ? a.ground : "claim", text: str(a.text), response: str(a.response), amend: !!a.amend })) };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (SIDES[f.side]) v.side = f.side;
    if (VEHICLES[f.vehicle]) v.vehicle = f.vehicle;
    for (const k of ["filedOn", "servedOn", "amendedOn"]) if (k in f) v[k] = iso(f[k]);
    caseData.rule12 = v;
    return v;
  }
  function setDefense(caseData, key, f = {}) {
    const v = set(caseData, {}), d = v.defenses[key];
    if (!d) return v;
    if (APPLIES[f.applies]) d.applies = f.applies;
    if ("raised" in f) d.raised = !!f.raised;
    if (d.applies === "yes" && !("raised" in f) && f.applies) d.raised = true;
    return v;
  }
  function addArg(caseData, a = {}) {
    if (!str(a.text)) return { error: "Describe their argument." };
    const v = set(caseData, {}), item = { ground: DEFENSES[a.ground] ? a.ground : "claim", text: str(a.text).slice(0, 2000), response: str(a.response).slice(0, 4000), amend: !!a.amend };
    v.args.push(item);
    return { item };
  }
  function setArg(caseData, i, f = {}) {
    const v = set(caseData, {}), a = v.args[Number(i)];
    if (!a) return v;
    if ("response" in f) a.response = str(f.response).slice(0, 4000);
    if ("amend" in f) a.amend = !!f.amend;
    if (DEFENSES[f.ground]) a.ground = f.ground;
    return v;
  }
  function removeArg(caseData, i) { const v = set(caseData, {}); v.args.splice(Number(i), 1); return v; }

  /** Last day to amend once as of right after their Rule 12(b) motion (federal: 21 days after service). */
  function amendDue(caseData, { law = "US" } = {}) {
    const v = state(caseData);
    if (isGA(law) || v.side !== "responding" || !v.servedOn) return "";
    return roll(addDays(v.servedOn, 21));
  }
  /** Waivable defenses that apply (or may) but aren't raised. */
  function atRisk(caseData) {
    const v = state(caseData);
    return Object.entries(v.defenses).filter(([k, d]) => DEFENSES[k].waived && d.applies !== "no" && !d.raised && (d.applies === "yes" || d.applies === "unsure")).map(([k, d]) => ({ key: k, label: DEFENSES[k].label, applies: d.applies }));
  }
  const looksFactual = t => /\b(fails? to allege|no facts?|does not allege|doesn'?t allege|conclusory|bare|threadbare|vague|lacks? (?:any )?(?:factual )?allegations?|without (?:any )?facts?|not pleaded|not pled|plausib)/i.test(str(t));

  function warnings(caseData, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const v = state(caseData), out = [], ga = isGA(law), cite = ga ? "O.C.G.A. § 9-11-12(h)(1)" : "Rule 12(g)(2) and 12(h)(1)";
    if (v.side === "moving") {
      const risk = atRisk(caseData);
      const yes = risk.filter(r => r.applies === "yes"), unsure = risk.filter(r => r.applies === "unsure");
      if (yes.length) out.push(`${yes.map(r => r.label).join(", ")} ${yes.length === 1 ? "applies but isn't" : "apply but aren't"} checked as raised. ${v.filedOn ? "If your first motion or answer left it out, it is likely waived" : "Include it in your first motion or answer or it's waived"} (${cite}).`);
      if (unsure.length) out.push(`Decide on ${unsure.map(r => r.label.toLowerCase()).join(", ")} before you file: these are lost if left out of the first motion or the answer.`);
      if (v.vehicle === "motion" && v.filedOn) out.push("After one Rule 12 motion, you generally can't file another pre-answer motion raising a defense you could have included (Rule 12(g)(2)). Defenses 6 and 7 can still go in the answer or a motion for judgment on the pleadings.");
      if (v.vehicle === "judgment") out.push("A motion for judgment on the pleadings comes after the pleadings close (the answer is filed) and uses the same standard as failure to state a claim.");
      if (v.defenses.subject.applies === "yes") out.push("Lack of subject-matter jurisdiction can't be waived; the court must dismiss whenever it's shown.");
      if (v.defenses.claim.applies === "yes") out.push(ga ? "Georgia uses notice pleading: dismissal for failure to state a claim is proper only if the complaint shows with certainty that the plaintiff could not get relief under any provable facts." : "For failure to state a claim, the court accepts the facts alleged as true and asks whether they plausibly show a right to relief (Twombly, Iqbal); argue only from what the complaint says.");
    } else {
      const due = amendDue(caseData, { law });
      const factual = v.args.filter(a => a.ground === "claim" && looksFactual(a.text));
      if (due && !v.amendedOn) out.push(due < today ? `The 21-day window to amend without permission (Rule 15(a)(1)(B)) ended ${due}; you can still ask leave to amend, which courts give freely when justice requires.` : `You can amend the complaint once without permission until ${due} (Rule 15(a)(1)(B)). If their motion is about missing facts, amending is often faster than opposing.`);
      if (ga) out.push("In Georgia you can amend once without permission any time before the pretrial order is entered (O.C.G.A. § 9-11-15(a)).");
      if (factual.length) out.push(`${factual.length} of their argument${factual.length === 1 ? " says" : "s say"} the complaint lacks facts. If you have those facts, adding them by amendment may answer the motion entirely.`);
      const blank = v.args.filter(a => !a.amend && !str(a.response)).length;
      if (blank) out.push(`${blank} argument${blank === 1 ? " has" : "s have"} no response yet.`);
      if (v.args.some(a => DEFENSES[a.ground].waived)) out.push("For personal jurisdiction, venue, process and service, check whether they waived the defense by leaving it out of an earlier motion or the answer.");
    }
    out.push("This is information, not legal advice.");
    return out;
  }

  const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const num = i => ROMAN[i] || String(i + 1);
  const P = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  const H = t => `<p style="margin: 12px 0 0;"><strong>${t}</strong></p>`;
  const STANDARD = {
    subject: () => "The party invoking the court's jurisdiction bears the burden to establish it. [Why the court lacks subject-matter jurisdiction.]",
    personal: () => "The plaintiff must make a prima facie showing of personal jurisdiction under the long-arm statute and due process. [The defendant's lack of contacts, ideally in a declaration.]",
    venue: () => "[Why venue is improper under the venue statute, and where it would be proper.]",
    process: () => "[The defect in the summons.]",
    service: () => "The plaintiff bears the burden of showing valid service. [How service was defective, with a declaration.]",
    claim: ga => ga ? "A motion to dismiss for failure to state a claim should be granted only if the allegations disclose with certainty that the plaintiff would not be entitled to relief under any state of provable facts. Austin v. Clark, 294 Ga. 773 (2014). [Each claim and the missing element.]"
      : "The Court accepts the well-pleaded facts as true but not legal conclusions, and asks whether they state a claim to relief that is plausible on its face. Ashcroft v. Iqbal, 556 U.S. 662 (2009); Bell Atlantic Corp. v. Twombly, 550 U.S. 544 (2007). [Each claim and the element its facts leave out.]",
    joinder: () => "[Who is missing, why they are required under Rule 19, and whether joinder is feasible.]"
  };
  function outlineHtml(caseData, { law = "US", party = "Defendant" } = {}) {
    const v = state(caseData), ga = isGA(law), rule = ga ? "O.C.G.A. § 9-11-12" : "Fed. R. Civ. P. 12";
    const grounds = Object.keys(DEFENSES).filter(k => v.defenses[k].applies === "yes" || v.defenses[k].raised);
    const kind = v.vehicle === "judgment" ? `judgment on the pleadings under ${ga ? "O.C.G.A. § 9-11-12(c)" : "Fed. R. Civ. P. 12(c)"}` : `dismissal under ${rule}(b)`;
    const out = [P(`${esc(party)} moves for ${kind} on the following grounds${grounds.length ? `: ${grounds.map(k => `${esc(DEFENSES[k].label.toLowerCase())} (${rule}(b)(${DEFENSES[k].n}))`).join("; ")}` : " [the grounds]"}.`)];
    grounds.forEach((k, i) => out.push(H(`${num(i)}. ${esc(DEFENSES[k].label)}`), P(esc(STANDARD[k](ga)))));
    out.push(P(`For these reasons, ${esc(party)} asks the Court to ${v.vehicle === "judgment" ? "enter judgment on the pleadings" : "dismiss the complaint"}${grounds.includes("claim") ? ", and as to failure to state a claim, to dismiss the claims identified above" : ""}.`));
    return out.join("");
  }
  function responseHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const v = state(caseData), out = [P(`${esc(party)} opposes the motion to dismiss. ${isGA(law) ? "Under Georgia's notice pleading, the complaint need only give fair notice of the claim." : "Taking the facts alleged as true, the complaint states plausible claims for relief."}`)];
    v.args.forEach((a, i) => out.push(H(`${num(i)}. ${esc(DEFENSES[a.ground].label)}: ${esc(a.text.length > 120 ? a.text.slice(0, 119) + "…" : a.text)}`),
      P(a.amend ? `${esc(party)} will amend the complaint to add the facts the motion says are missing, which moots this argument.` : esc(a.response) || "[Your response, with cites to the complaint.]")));
    if (!v.args.length) out.push(P("[Each argument in their motion and your response.]"));
    if (v.args.some(a => a.amend)) out.push(P(`In the alternative, if the Court finds any claim insufficiently pleaded, ${esc(party)} asks leave to amend.`));
    out.push(P(`For these reasons, ${esc(party)} asks the Court to deny the motion.`));
    return out.join("");
  }

  function deadlineEntries(caseData, { law = "US" } = {}) {
    const raw = caseData && caseData.rule12;
    if (!raw || typeof raw !== "object") return [];
    const due = amendDue(caseData, { law });
    if (!due) return [];
    const v = state(caseData);
    return [{ id: "rule12-amend", type: "court", kind: "amend", title: "Amend the complaint without permission (after their motion to dismiss)", due, rule: "Fed. R. Civ. P. 15(a)(1)(B)",
      steps: ["Decide whether adding facts answers their motion.", "File the amended complaint, or the response to the motion."], servedOn: v.servedOn, method: "", count: 1, done: !!v.amendedOn }];
  }

  return { DEFENSES, APPLIES, SIDES, VEHICLES, state, set, setDefense, addArg, setArg, removeArg, amendDue, atRisk, looksFactual, warnings, outlineHtml, responseHtml, deadlineEntries };
});
