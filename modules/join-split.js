// Join or split cases (issue #681): consolidate cases that share questions of law or fact, sever a party or claim
// that was misjoined, or try issues separately. Federal: Fed. R. Civ. P. 42(a) (consolidation), 42(b) (separate
// trials), 21 (misjoinder: the court may drop a party or sever a claim), 20(a) (parties may be joined when the claims
// arise from the same transaction or occurrence and share a common question). Georgia: O.C.G.A. §§ 9-11-42(a), (b),
// 9-11-21, 9-11-20. Many courts also require a notice of related case by local rule. Pure logic shared with the tests.
//
//   caseData.joinSplit = { kind: "consolidate"|"sever"|"separate", related: [{ caseNumber, court, caption, judge, stage }],
//                          common: [], reasons: [], target, issues: [] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JoinSplit = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = s => str(s).toLowerCase().replace(/\b(the|court|of|for|county|district|division)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").sort().join(" ");

  const RULES = {
    US: { consolidate: "Fed. R. Civ. P. 42(a)", separate: "Fed. R. Civ. P. 42(b)", sever: "Fed. R. Civ. P. 21", joinder: "Fed. R. Civ. P. 20(a)" },
    GA: { consolidate: "O.C.G.A. § 9-11-42(a)", separate: "O.C.G.A. § 9-11-42(b)", sever: "O.C.G.A. § 9-11-21", joinder: "O.C.G.A. § 9-11-20(a)" }
  };
  const law = l => RULES[str(l).toUpperCase()] || { consolidate: "your court's rule on consolidation", separate: "your court's rule on separate trials", sever: "your court's rule on misjoinder", joinder: "your court's rule on joining parties" };
  const KINDS = {
    consolidate: "Combine this case with a related one",
    sever: "Split off a party or a claim that doesn't belong",
    separate: "Keep one case, but try some issues or claims separately"
  };
  const STAGES = ["Just filed", "Pleadings", "Discovery", "Dispositive motions", "Ready for trial"];
  const FACTORS = {
    consolidate: ["Common questions of law or fact", "The risk of inconsistent results", "Savings of time and expense for the parties, witnesses and court", "Whether the cases are at similar stages", "Any risk of confusion or unfair prejudice"],
    sever: ["Whether the claims arise from the same transaction or occurrence", "Whether they share a common question of law or fact", "Whether trying them together would be unfair or confusing", "Whether separate cases would save or waste time"],
    separate: ["Convenience", "Avoiding unfair prejudice (for example, evidence of insurance or of other claims)", "Speed and economy", "Whether a separate trial of one issue could end the case (liability before damages)"]
  };

  function state(caseData) {
    const j = caseData.joinSplit && typeof caseData.joinSplit === "object" ? caseData.joinSplit : (caseData.joinSplit = {});
    for (const k of ["related", "common", "reasons", "issues"]) if (!Array.isArray(j[k])) j[k] = [];
    if (!KINDS[j.kind]) j.kind = "consolidate";
    return j;
  }
  const list = x => (Array.isArray(x) ? x : str(x).split("\n")).map(s => str(s).trim().slice(0, 800)).filter(Boolean).slice(0, 30);
  function set(caseData, f = {}) {
    const j = state(caseData);
    if ("kind" in f) j.kind = KINDS[f.kind] ? f.kind : "consolidate";
    if ("target" in f) j.target = str(f.target).trim().slice(0, 300);
    for (const k of ["common", "reasons", "issues"]) if (k in f) j[k] = list(f[k]);
    if ("related" in f) j.related = (Array.isArray(f.related) ? f.related : []).map(clean).filter(r => r.caseNumber || r.caption).slice(0, 20);
    return j;
  }
  function clean(r) {
    return { caseNumber: str(r && r.caseNumber).trim().slice(0, 80), court: str(r && r.court).trim().slice(0, 200), caption: str(r && r.caption).trim().slice(0, 300),
      judge: str(r && r.judge).trim().slice(0, 120), stage: STAGES.includes(str(r && r.stage)) ? str(r.stage) : "" };
  }
  function addRelated(caseData, r) {
    const c = clean(r);
    if (!c.caseNumber && !c.caption) return { error: "Enter the case number or the caption." };
    state(caseData).related.push(c);
    return { related: c };
  }

  function warnings(caseData, { law: l = "US", court = "", stage = "", judge = "" } = {}) {
    const j = state(caseData), out = [];
    if (j.kind === "consolidate") {
      if (!j.related.length) out.push("Add the related case: its number, court and caption.");
      for (const r of j.related) {
        if (court && r.court && norm(r.court) !== norm(court)) out.push(`${r.caseNumber || r.caption} is in ${r.court}. Cases can only be consolidated in the same court; it would have to be transferred first.`);
        if (stage && r.stage && Math.abs(STAGES.indexOf(r.stage) - STAGES.indexOf(stage)) >= 2) out.push(`${r.caseNumber || r.caption} is at a different stage (${r.stage}). Courts are slow to combine cases far apart; expect the other side to argue delay.`);
        if (judge && r.judge && norm(r.judge) !== norm(judge)) out.push(`Different judges: the motion usually goes to the judge with the earlier-filed case. Check the local rule.`);
      }
      if (!j.common.length) out.push("List the questions of fact or law the cases share. That is what the rule requires.");
      out.push("Many courts require a notice of related case when you learn of one, even without a motion. Check your local rules.");
    } else if (j.kind === "sever") {
      if (!j.target) out.push("Name the party or claim to split off.");
      if (!j.reasons.length) out.push(`Explain why it doesn't belong: a different transaction or occurrence, no common question (${law(l).joinder}), or unfair prejudice if tried together.`);
      out.push("Misjoinder is not a reason to dismiss the whole case; the court drops or severs the misjoined part.");
    } else {
      if (!j.issues.length) out.push("List the issues or claims to try separately, and the order (for example, liability first, then damages).");
      if (!j.reasons.length) out.push("Explain the convenience, prejudice or savings that justify separate trials.");
      out.push("If there's a jury, separate trials can't re-decide the same fact before two juries; frame the split so it doesn't.");
    }
    return out;
  }

  function motionHtml(caseData, { law: l = "US", role = "Plaintiff", caseNumber = "" } = {}) {
    const j = state(caseData), rule = law(l);
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const num = (xs, fallback) => (xs.length ? xs : [fallback]).map((x, i) => p(`${i + 1}. ${esc(x)}`)).join("");
    if (j.kind === "consolidate") {
      const rel = j.related.map(r => `${esc(r.caption || "")}${r.caseNumber ? `, No. ${esc(r.caseNumber)}` : ""}${r.court ? ` (${esc(r.court)})` : ""}`).join("; ") || "[the related case]";
      return [
        p(`${esc(role)} moves under ${esc(rule.consolidate)} to consolidate this action${caseNumber ? `, No. ${esc(caseNumber)},` : ""} with ${rel}.`),
        p("The actions involve these common questions of law or fact:"), num(j.common, "[state the common questions]"),
        j.reasons.length ? p("Consolidation will serve these ends:") + num(j.reasons, "") : p("Consolidation will avoid duplicate discovery and hearings, spare the witnesses from testifying twice, and prevent inconsistent results, without unfair prejudice to any party."),
        p(`${esc(role)} asks the Court to consolidate the actions${j.related.length ? " for all purposes, or at least for discovery and pretrial proceedings," : ""} and to direct that future filings bear the consolidated caption.`)
      ].join("");
    }
    if (j.kind === "sever") {
      return [
        p(`${esc(role)} moves under ${esc(rule.sever)} to sever ${esc(j.target) || "[the party or claim]"} from this action.`),
        p(`Parties and claims may be joined in one action only when they arise from the same transaction or occurrence and share a common question of law or fact (${esc(rule.joinder)}). They do not here:`),
        num(j.reasons, "[explain why]"),
        p(`${esc(role)} asks the Court to sever ${esc(j.target) || "[the party or claim]"} and to proceed with it, if at all, as a separate action.`)
      ].join("");
    }
    return [
      p(`${esc(role)} moves under ${esc(rule.separate)} for separate trials of the following issues or claims, in this order:`),
      num(j.issues, "[list the issues]"),
      p("Separate trials are warranted because:"), num(j.reasons, "[state the convenience, prejudice or economy]"),
      p(`${esc(role)} asks the Court to order separate trials as set out above.`)
    ].join("");
  }

  function relatedNoticeHtml(caseData, { role = "Plaintiff" } = {}) {
    const j = state(caseData), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    return [
      p(`${esc(role)} gives notice that the following case is related to this action:`),
      ...j.related.map(r => p(`${esc(r.caption || "[caption]")}${r.caseNumber ? `, No. ${esc(r.caseNumber)}` : ""}${r.court ? `, ${esc(r.court)}` : ""}${r.judge ? ` (Judge ${esc(r.judge.replace(/^judge\s+/i, ""))})` : ""}.`)),
      j.common.length ? p(`The cases share these questions: ${j.common.map(esc).join("; ")}.`) : ""
    ].join("");
  }

  return { RULES, KINDS, STAGES, FACTORS, state, set, addRelated, warnings, motionHtml, relatedNoticeHtml };
});
