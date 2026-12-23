// Hold off collection during an appeal (issue #683). An appeal doesn't stop the winner from collecting a money
// judgment unless it is stayed. Federal: Fed. R. Civ. P. 62(a) (no execution for 30 days after entry), 62(b) (a stay
// by bond or other security, effective when the court approves it), Fed. R. App. P. 8(a)(1) (ask the district court
// first); a stay without a bond is the exception (Dillon v. City of Chicago, 866 F.2d 902, 904-05 (7th Cir. 1988)).
// Georgia: O.C.G.A. § 9-11-62(a) (a short automatic stay after entry) and § 5-6-46(a) (the notice of appeal acts as
// supersedeas once the trial court costs are paid, but on the appellee's motion the court requires a bond).
// The bond is customarily the judgment plus interest for the appeal and costs. Pure logic shared with the tests.
//
//   caseData.stay = { side: "debtor"|"creditor", judgmentOn, amount, costs (cents), rate (percent a year), months,
//                     security: "bond"|"none"|"other", reasons: [], costsPaidOn, movedOn, bondPostedOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.StayAppeal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };
  const cents = v => { if (typeof v === "number") return Math.max(0, Math.round(v)); const n = parseFloat(str(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0; };
  const money = c => `$${(Math.round(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const RULES = {
    US: { auto: "Fed. R. Civ. P. 62(a)", autoDays: 30, bond: "Fed. R. Civ. P. 62(b)", first: "Fed. R. App. P. 8(a)(1)", noBond: "Dillon v. City of Chicago, 866 F.2d 902, 904-05 (7th Cir. 1988)" },
    GA: { auto: "O.C.G.A. § 9-11-62(a)", autoDays: 10, bond: "O.C.G.A. § 5-6-46(a)", first: "", noBond: "O.C.G.A. § 5-6-46(a)", costsSupersede: true }
  };
  const law = l => RULES[str(l).toUpperCase()] || { auto: "your state's rule on stays of execution", autoDays: 0, bond: "your state's supersedeas bond rule", first: "", noBond: "" };
  const NO_BOND_REASONS = [
    "The judgment is small next to my assets, and I can show I can pay it",
    "Posting a bond would put my other creditors at risk or force me into bankruptcy",
    "I have property that can secure the judgment instead (a lien or a deposit)",
    "Collection is simple and the other side is not at risk while the appeal is pending"
  ];

  function state(caseData) {
    const s = caseData.stay && typeof caseData.stay === "object" ? caseData.stay : (caseData.stay = {});
    if (!Array.isArray(s.reasons)) s.reasons = [];
    const j = caseData.judgment && typeof caseData.judgment === "object" ? caseData.judgment : {};
    const a = caseData.appeal && typeof caseData.appeal === "object" ? caseData.appeal : {};
    if (!s.judgmentOn) s.judgmentOn = iso(j.enteredOn) || iso(a.judgmentOn) || "";
    if (s.amount == null && j.amount != null) s.amount = cents(j.amount);
    if (s.costs == null && j.costs != null) s.costs = cents(j.costs);
    if (s.rate == null && j.rate != null && Number.isFinite(Number(j.rate))) s.rate = Number(j.rate);
    if (!s.side) s.side = a.side === "appellee" ? "creditor" : "debtor";
    if (!s.months) s.months = 18;
    if (!s.security) s.security = "bond";
    return s;
  }
  function set(caseData, f = {}) {
    const s = state(caseData);
    if ("side" in f) s.side = f.side === "creditor" ? "creditor" : "debtor";
    for (const k of ["judgmentOn", "costsPaidOn", "movedOn", "bondPostedOn"]) if (k in f) s[k] = iso(f[k]);
    for (const k of ["amount", "costs"]) if (k in f) s[k] = cents(f[k]);
    if ("rate" in f) { const r = parseFloat(f.rate); s.rate = Number.isFinite(r) && r >= 0 && r < 50 ? r : 0; }
    if ("months" in f) { const m = parseInt(f.months, 10); s.months = m > 0 && m <= 60 ? m : 18; }
    if ("security" in f) s.security = ["bond", "none", "other"].includes(f.security) ? f.security : "bond";
    if ("reasons" in f) s.reasons = (Array.isArray(f.reasons) ? f.reasons : str(f.reasons).split("\n")).map(x => str(x).trim().slice(0, 600)).filter(Boolean).slice(0, 12);
    return s;
  }

  /** The bond customarily asked for: the judgment, interest for the expected length of the appeal, and costs */
  function bondEstimate(caseData) {
    const s = state(caseData);
    const amount = cents(s.amount), costs = cents(s.costs);
    const interest = Math.round(amount * (Number(s.rate) || 0) / 100 * (s.months / 12));
    return { amount, interest, costs, total: amount + interest + costs, months: s.months, rate: Number(s.rate) || 0 };
  }
  function autoStayEnds(caseData, { law: l = "US" } = {}) {
    const s = state(caseData), d = law(l).autoDays;
    return s.judgmentOn && d ? addDays(s.judgmentOn, d) : "";
  }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const s = state(caseData), rule = law(l), out = [], ends = autoStayEnds(caseData, { law: l });
    if (!s.judgmentOn) out.push("Enter the date the judgment was entered.");
    if (!s.amount) out.push("Enter the judgment amount.");
    if (s.side === "debtor") {
      if (ends && !s.bondPostedOn && !(rule.costsSupersede && s.costsPaidOn)) out.push(today > ends
        ? `The automatic pause on collection ended on ${long(ends)}. The other side can collect now unless the court approves a stay.`
        : `The other side can't collect until ${long(ends)} (${rule.auto}). Ask for a stay before then.`);
      if (rule.costsSupersede && !s.costsPaidOn) out.push(`In Georgia, the notice of appeal acts as a stay once you pay the trial court's costs (${rule.bond}). Ask the clerk for the amount and pay it.`);
      if (rule.costsSupersede && s.costsPaidOn) out.push("The other side can still ask the court to require a bond. Be ready to show what you can post.");
      if (s.security === "none" && s.reasons.length < 2) out.push(`A stay without a bond is the exception. Give specific reasons, with proof of your finances${rule.noBond ? ` (${rule.noBond})` : ""}.`);
      if (rule.first) out.push(`Ask the trial court first; the appeals court expects that (${rule.first}).`);
    } else {
      if (ends) out.push(today > ends ? `The automatic pause ended on ${long(ends)}. Unless a stay was approved, collection can begin.` : `You can't collect until ${long(ends)} (${rule.auto}).`);
      if (rule.costsSupersede) out.push(`If they appeal and pay costs, that stays collection. You can ask the court to require a supersedeas bond (${rule.bond}).`);
      else out.push("If they ask for a stay, ask that the bond cover the judgment, interest for the appeal, and costs.");
    }
    return out;
  }

  function motionHtml(caseData, { law: l = "US", role = "Defendant" } = {}) {
    const s = state(caseData), rule = law(l), b = bondEstimate(caseData);
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    if (s.side === "creditor") {
      return [
        p(`${esc(role)} moves under ${esc(rule.bond)} for an order requiring a supersedeas bond as a condition of any stay of the judgment entered on ${esc(long(s.judgmentOn)) || "[date]"} pending appeal.`),
        p(`The judgment is for ${money(b.amount)}${b.costs ? `, with costs of ${money(b.costs)}` : ""}. An appeal of about ${b.months} months will accrue about ${money(b.interest)} in interest at ${b.rate}% a year.`),
        p(`${esc(role)} asks that the bond be set at no less than ${money(b.total)}, and that execution proceed if it is not posted.`)
      ].join("");
    }
    const out = [p(`${esc(role)} moves under ${esc(rule.bond)} for a stay of execution of the judgment entered on ${esc(long(s.judgmentOn)) || "[date]"} while the appeal is pending.`)];
    out.push(p(`The judgment is for ${money(b.amount)}${b.costs ? `, with costs of ${money(b.costs)}` : ""}.`));
    if (s.security === "bond") out.push(p(`${esc(role)} offers a supersedeas bond of ${money(b.total)}, covering the judgment, interest for about ${b.months} months at ${b.rate}% a year (${money(b.interest)}), and costs, and asks the Court to approve it.`));
    else if (s.security === "other") out.push(p(`${esc(role)} offers the following security in place of a bond, and asks the Court to approve it:`), ...s.reasons.map((r, i) => p(`${i + 1}. ${esc(r)}`)));
    else out.push(p(`${esc(role)} asks the Court to stay execution without a bond${rule.noBond ? ` (see ${esc(rule.noBond)})` : ""}, for these reasons:`), ...(s.reasons.length ? s.reasons : ["[state specific reasons, with proof]"]).map((r, i) => p(`${i + 1}. ${esc(r)}`)));
    out.push(p(`${esc(role)} asks that execution be stayed until the appeal is decided.`));
    return out.join("");
  }

  function deadlineEntries(caseData, { law: l = "US", today = todayIso() } = {}) {
    const s = caseData.stay;
    if (!s || typeof s !== "object" || s.bondPostedOn || s.movedOn) return [];
    const ends = autoStayEnds(caseData, { law: l });
    if (!ends || ends < today) return [];
    return [{ id: "stay-ends", type: "event", kind: "stay", title: s.side === "creditor" ? "Collection may begin (automatic stay ends)" : "Automatic stay on collection ends: ask for a stay before this",
      due: ends, rule: `${law(l).auto}`, steps: s.side === "creditor" ? ["Check whether a stay or bond was approved before collecting."] : ["File the motion to stay, with the bond or the reasons for none."],
      servedOn: s.judgmentOn, method: "", count: 1, done: false }];
  }

  return { RULES, NO_BOND_REASONS, state, set, bondEstimate, autoStayEnds, warnings, motionHtml, deadlineEntries, money };
});
