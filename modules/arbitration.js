// Arbitration clause (issue #680): move to compel arbitration and stay the case, or oppose it. Federal Arbitration
// Act, 9 U.S.C. §§ 2-4 (agreements enforceable; stay of the lawsuit; petition to compel); a court must stay rather than
// dismiss when asked (Smith v. Spizzirri, 601 U.S. 472 (2024)). Waiver by litigating first needs no showing of
// prejudice (Morgan v. Sundance, Inc., 596 U.S. 411 (2022)). A delegation clause sends questions about scope to the
// arbitrator, and a challenge must aim at the delegation clause itself (Rent-A-Center, West, Inc. v. Jackson, 561 U.S.
// 63 (2010); Henry Schein, Inc. v. Archer & White Sales, Inc., 586 U.S. 63 (2019)). Denial of a motion to compel can be
// appealed at once, and the case pauses meanwhile (9 U.S.C. § 16; Coinbase, Inc. v. Bielski, 599 U.S. 736 (2023)).
// Georgia Arbitration Code: O.C.G.A. § 9-9-6. Pure logic shared with the tests.
//
//   caseData.arbitration = { side: "compel"|"oppose", clause, source, agreed: "signed"|"online"|"handbook"|"none"|"unsure",
//                            appearedOn, demandedOn, steps: [ids of court steps already taken by the side wanting arbitration], grounds: [] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Arbitration = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };

  const LAW = {
    US: { compel: "9 U.S.C. §§ 3-4", stay: "9 U.S.C. § 3", appeal: "9 U.S.C. § 16" },
    GA: { compel: "O.C.G.A. § 9-9-6 and 9 U.S.C. §§ 3-4", stay: "O.C.G.A. § 9-9-6(e) and 9 U.S.C. § 3", appeal: "9 U.S.C. § 16" }
  };
  const law = l => LAW[str(l).toUpperCase()] || { compel: "9 U.S.C. §§ 3-4 and your state's arbitration statute", stay: "9 U.S.C. § 3", appeal: "9 U.S.C. § 16" };
  const AGREED = { signed: "Signed a paper or electronic contract", online: "Clicked \"I agree\" or accepted terms online", handbook: "In an employee handbook or a notice", none: "Never agreed to it", unsure: "Not sure" };
  const STEPS = {
    answer: "Filed an answer without raising arbitration",
    merits: "Filed a motion on the merits (dismissal, summary judgment)",
    discovery: "Served or answered discovery",
    counterclaim: "Filed a counterclaim",
    schedule: "Agreed to a scheduling order or trial date",
    hearing: "Took part in a hearing on the merits"
  };
  const GROUNDS = {
    noAgreement: { label: "There is no agreement to arbitrate (never signed or accepted it)", cite: "9 U.S.C. § 4 (the making of the agreement is for the court)" },
    scope: { label: "This dispute isn't covered by the clause", cite: "" },
    carveOut: { label: "The clause excludes this kind of claim (for example, small claims)", cite: "" },
    waiver: { label: "They gave up arbitration by litigating in court first", cite: "Morgan v. Sundance, Inc., 596 U.S. 411 (2022)" },
    unconscionable: { label: "The clause is unfair under state contract law (hidden, one-sided, or unaffordable)", cite: "9 U.S.C. § 2" },
    exempt: { label: "The Federal Arbitration Act doesn't apply (for example, a transportation worker)", cite: "9 U.S.C. § 1; Southwest Airlines Co. v. Saxon, 596 U.S. 450 (2022)" }
  };

  function state(caseData) {
    const a = caseData.arbitration && typeof caseData.arbitration === "object" ? caseData.arbitration : (caseData.arbitration = {});
    if (!Array.isArray(a.steps)) a.steps = [];
    if (!Array.isArray(a.grounds)) a.grounds = [];
    if (!a.side) a.side = "oppose";
    return a;
  }
  function set(caseData, f = {}) {
    const a = state(caseData);
    if ("side" in f) a.side = f.side === "compel" ? "compel" : "oppose";
    if ("clause" in f) a.clause = str(f.clause).trim().slice(0, 20000);
    if ("source" in f) a.source = str(f.source).trim().slice(0, 300);
    if ("agreed" in f) a.agreed = AGREED[f.agreed] ? f.agreed : "";
    for (const k of ["appearedOn", "demandedOn"]) if (k in f) a[k] = iso(f[k]);
    if ("steps" in f) a.steps = (Array.isArray(f.steps) ? f.steps : []).filter(s => STEPS[s]);
    if ("grounds" in f) a.grounds = (Array.isArray(f.grounds) ? f.grounds : []).filter(g => GROUNDS[g]);
    return a;
  }

  /** What the clause's own words show: [{ id, label, quote }] */
  function readClause(text) {
    const t = str(text), out = [];
    const find = (id, label, re) => { const m = t.match(re); if (m) out.push({ id, label, quote: t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60).replace(/\s+/g, " ").trim() }); };
    find("delegation", "Delegation: the arbitrator decides whether the clause applies", /\b(arbitrability|delegat\w*|(arbitrator|arbitral tribunal)[^.]{0,120}\b(scope|validity|enforceability|interpretation|applicability)|(rules of the American Arbitration Association|AAA (Consumer |Commercial )?Rules|JAMS (Streamlined |Comprehensive )?(Arbitration )?Rules))\b/i);
    find("carveOut", "Small claims or other claims are carved out", /\bsmall[- ]claims\b|\bexcept(ed)? (for|from)\b[^.]{0,80}\b(claims?|actions?|injunct\w*)\b/i);
    find("classWaiver", "Class and group claims are waived", /\bclass (action|arbitration|wide)|\brepresentative (action|proceeding|basis)|\bon an individual basis\b/i);
    find("optOut", "You may have been able to opt out", /\bopt[- ]?out\b|\breject this (arbitration )?(provision|clause|agreement)\b/i);
    find("costs", "Who pays the arbitration fees", /\b(filing|arbitration|arbitrator'?s?) fees?\b[^.]{0,120}/i);
    find("survival", "The clause survives the end of the contract", /\bsurviv\w*\b/i);
    find("venue", "Where the arbitration happens", /\b(arbitration shall|hearing shall|held|take place|conducted) (be )?(held |conducted )?in\b[^.]{0,80}/i);
    return out;
  }

  /** Waiver by litigating: the court steps already taken and the time since appearing */
  function waiverSigns(caseData, { today = todayIso() } = {}) {
    const a = state(caseData);
    const signs = a.steps.map(s => STEPS[s]);
    const from = a.appearedOn, to = a.demandedOn || today;
    const days = from ? daysBetween(from, to) : 0;
    if (days > 90) signs.push(`${days} days passed between appearing in the case and asking for arbitration`);
    return { signs, days, strong: a.steps.length >= 2 || (a.steps.length >= 1 && days > 90) };
  }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const a = state(caseData), out = [], found = readClause(a.clause).map(f => f.id), w = waiverSigns(caseData, { today });
    if (!a.clause) out.push("Paste the arbitration clause, word for word, and say where it comes from (which contract, which page).");
    if (a.side === "compel") {
      if (w.signs.length) out.push(`Asking now risks a finding that arbitration was given up by litigating first: ${w.signs.map(x => x.charAt(0).toLowerCase() + x.slice(1)).join("; ")} (Morgan v. Sundance, 596 U.S. 411 (2022)).`);
      if (["none", "unsure"].includes(a.agreed)) out.push("You'll need proof the other side agreed: the signed contract, or records of the online acceptance.");
      if (found.includes("carveOut")) out.push("The clause carves out some claims. Check this case isn't one of them.");
      out.push("Ask for a stay of the lawsuit, not dismissal; a court must stay it when asked (Smith v. Spizzirri, 601 U.S. 472 (2024)).");
    } else {
      if (found.includes("delegation")) out.push("The clause sends questions of scope or validity to the arbitrator. To have the court decide, aim your challenge at that delegation language specifically (Rent-A-Center v. Jackson, 561 U.S. 63 (2010)).");
      if (w.strong) out.push(`They litigated first (${w.signs.map(x => x.charAt(0).toLowerCase() + x.slice(1)).join("; ")}). That supports waiver.`);
      if (found.includes("carveOut") && !a.grounds.includes("carveOut")) out.push("The clause carves out some claims; see whether yours is one.");
      if (found.includes("optOut")) out.push("The clause mentions opting out. If you sent an opt-out, find it; it may end the question.");
      if (!a.grounds.length) out.push("Pick the grounds for opposing.");
      out.push(`If the court denies the motion, the other side can appeal at once and the case usually pauses meanwhile (${law(l).appeal}; Coinbase v. Bielski, 599 U.S. 736 (2023)).`);
    }
    return out;
  }

  function motionHtml(caseData, { law: l = "US", role = "Defendant", other = "" } = {}) {
    const a = state(caseData), rule = law(l), found = readClause(a.clause);
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const quote = a.clause ? `<blockquote style="margin: 12px 0.75in; line-height: 1.5;">${esc(a.clause.slice(0, 4000))}</blockquote>` : `<p style="margin: 12px 0.75in;">[quote the clause]</p>`;
    const src = esc(a.source) || "the parties' agreement";
    if (a.side === "compel") {
      return [
        p(`${esc(role)} moves under ${esc(rule.compel)} for an order compelling ${esc(other) || "the other party"} to arbitrate the claims in this action and staying this action until the arbitration is complete (${esc(rule.stay)}).`),
        p(`${src} contains this agreement to arbitrate:`), quote,
        p(`${esc(other) || "The other party"} agreed to it${a.agreed && AGREED[a.agreed] && a.agreed !== "unsure" && a.agreed !== "none" ? ` (${esc(AGREED[a.agreed].toLowerCase())})` : ""}. The claims in this action arise from the same relationship and fall within the clause.`),
        found.some(f => f.id === "delegation") ? p("The clause delegates questions of arbitrability to the arbitrator, so any dispute over its scope is for the arbitrator (Henry Schein, Inc. v. Archer & White Sales, Inc., 586 U.S. 63 (2019)).") : "",
        p(`${esc(role)} has not acted inconsistently with the right to arbitrate${a.appearedOn ? `, and raises it promptly after appearing on ${esc(long(a.appearedOn))}` : ""}.`),
        p(`${esc(role)} asks the Court to compel arbitration and to stay this action (Smith v. Spizzirri, 601 U.S. 472 (2024)).`)
      ].join("");
    }
    const w = waiverSigns(caseData);
    const parts = [p(`${esc(role)} opposes the motion to compel arbitration, for the following reasons.`)];
    let n = 0;
    for (const g of a.grounds) {
      n++;
      let body = esc(GROUNDS[g].label) + ".";
      if (g === "waiver" && w.signs.length) body += ` Before asking for arbitration, the moving party ${w.signs.map(s => esc(s.charAt(0).toLowerCase() + s.slice(1))).join("; ")}. Waiver requires no showing of prejudice.`;
      if (g === "noAgreement") body += " The party seeking arbitration must prove an agreement was made, and the Court decides that question.";
      if (g === "carveOut") { const c = found.find(f => f.id === "carveOut"); if (c) body += ` The clause itself says: "${esc(c.quote)}".`; }
      parts.push(p(`${n}. ${body}${GROUNDS[g].cite ? ` (${esc(GROUNDS[g].cite)})` : ""}`));
    }
    if (!n) parts.push(p("1. [state the grounds]"));
    if (a.clause) parts.push(p(`The clause relied on reads:`), quote);
    parts.push(p(`${esc(role)} asks the Court to deny the motion${a.grounds.includes("noAgreement") ? ", or in the alternative to hold a trial on whether an agreement was made (9 U.S.C. § 4)" : ""}.`));
    return parts.join("");
  }

  return { LAW, AGREED, STEPS, GROUNDS, state, set, readClause, waiverSigns, warnings, motionHtml };
});
