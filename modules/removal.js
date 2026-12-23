// Removal and remand (issue #658): a state case can be removed to federal court if it could have been filed there
// (a federal question, 28 U.S.C. § 1331, or complete diversity with more than $75,000 in controversy, § 1332(a)),
// within 30 days of service (§ 1446(b)), with every served defendant joining (§ 1446(b)(2)(A)). A diversity case
// can't be removed by a defendant who is a citizen of the state where it was filed (§ 1441(b)(2)). A motion to
// remand for a defect other than jurisdiction is due 30 days after removal; lack of jurisdiction can be raised
// any time before final judgment (§ 1447(c)). Pure logic shared with the tests.
//
//   caseData.removal = { servedOn, removedOn, removedBy, forumState, plaintiffStates, defendantStates, amount,
//                        consented, federalDistrict, stateCourt: { jurisdiction, courtType, county, courtDistrict } | null }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Removal = factory();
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

  const LAW = {
    question: "28 U.S.C. § 1331", diversity: "28 U.S.C. § 1332(a)", removal: "28 U.S.C. § 1441", time: "28 U.S.C. § 1446(b)",
    consent: "28 U.S.C. § 1446(b)(2)(A)", forum: "28 U.S.C. § 1441(b)(2)", remand: "28 U.S.C. § 1447(c)", oneYear: "28 U.S.C. § 1446(c)(1)"
  };
  const AMOUNT = 75000;
  // Words in a claim that point to federal law
  const FEDERAL = /\b(U\.?\s?S\.?\s?C\.?|United States Code|§\s?1983|section 1983|civil rights act|title vii|ADA\b|americans with disabilities|FLSA|fair labor standards|FDCPA|fair debt collection|FCRA|fair credit reporting|TCPA|telephone consumer protection|ERISA|RICO|lanham act|copyright|patent|sherman act|federal (law|statute|act|constitution)|fourth amendment|fourteenth amendment|first amendment|due process clause|constitution of the united states)\b/i;

  const states = v => (Array.isArray(v) ? v : str(v).split(/[,;\n]/)).map(s => str(s).trim().toUpperCase().slice(0, 30)).filter(Boolean);
  function state(caseData) {
    const r = caseData.removal && typeof caseData.removal === "object" ? caseData.removal : (caseData.removal = {});
    return r;
  }
  function set(caseData, fields = {}) {
    const r = state(caseData);
    for (const k of ["servedOn", "removedOn"]) if (k in fields) r[k] = iso(fields[k]);
    for (const k of ["removedBy", "federalDistrict"]) if (k in fields) r[k] = str(fields[k]).trim().slice(0, 200);
    if ("forumState" in fields) r.forumState = str(fields.forumState).trim().toUpperCase().slice(0, 30);
    for (const k of ["plaintiffStates", "defendantStates"]) if (k in fields) r[k] = states(fields[k]);
    if ("amount" in fields) { const n = Number(str(fields.amount).replace(/[$,\s]/g, "")); r.amount = n > 0 ? n : 0; }
    if ("consented" in fields) r.consented = fields.consented === true || fields.consented === "true" || fields.consented === "on" ? true : fields.consented === "" || fields.consented == null ? null : false;
    return r;
  }

  /** Counts that cite federal law */
  function federalClaims(caseData) {
    return (Array.isArray(caseData.counts) ? caseData.counts : []).filter(c => c && typeof c === "object")
      .map((c, i) => ({ index: i, title: str(c.title) || `Count ${i + 1}`, text: `${str(c.title)} ${str(c.description)} ${str(c.law)} ${str(c.statute)}` }))
      .filter(c => FEDERAL.test(c.text)).map(({ index, title }) => ({ index, title }));
  }

  /** Complete diversity and the amount: { known, complete, overlap, amountOk, forumDefendant } */
  function diversity(caseData) {
    const r = state(caseData);
    const p = r.plaintiffStates || [], d = r.defendantStates || [];
    const known = p.length > 0 && d.length > 0;
    const overlap = p.filter(s => d.includes(s));
    const forum = r.forumState || "";
    return {
      known, complete: known && overlap.length === 0, overlap: [...new Set(overlap)],
      amountKnown: Number(r.amount) > 0, amountOk: Number(r.amount) > AMOUNT,
      forumDefendant: !!forum && d.includes(forum)
    };
  }

  /** Could the case be heard in federal court? { basis: [...], removable, notes } */
  function assess(caseData) {
    const fq = federalClaims(caseData), dv = diversity(caseData);
    const basis = [];
    if (fq.length) basis.push("question");
    if (dv.complete && dv.amountOk) basis.push("diversity");
    const notes = [];
    if (fq.length) notes.push(`${fq.length} count${fq.length === 1 ? "" : "s"} cite${fq.length === 1 ? "s" : ""} federal law (${LAW.question}): ${fq.map(c => c.title).join("; ")}.`);
    else notes.push(`No count cites federal law that this check recognizes (${LAW.question}).`);
    if (!dv.known) notes.push("Enter each side's state of citizenship to check diversity.");
    else if (!dv.complete) notes.push(`Not complete diversity: both sides include ${dv.overlap.join(", ")} (${LAW.diversity}).`);
    else if (!dv.amountKnown) notes.push(`Complete diversity; enter the amount in controversy (it must be more than $${AMOUNT.toLocaleString("en-US")}).`);
    else if (!dv.amountOk) notes.push(`Complete diversity, but the amount isn't more than $${AMOUNT.toLocaleString("en-US")} (${LAW.diversity}).`);
    else notes.push(`Complete diversity and more than $${AMOUNT.toLocaleString("en-US")} in controversy (${LAW.diversity}).`);
    if (basis.length === 1 && basis[0] === "diversity" && dv.forumDefendant) notes.push(`A defendant is a citizen of the state where the case was filed, which bars removal on diversity alone (${LAW.forum}).`);
    const removable = basis.includes("question") || (basis.includes("diversity") && !dv.forumDefendant);
    return { basis, removable, notes, federalClaims: fq, diversity: dv };
  }

  const removeBy = caseData => (state(caseData).servedOn ? addDays(state(caseData).servedOn, 30) : "");
  const remandBy = caseData => (state(caseData).removedOn ? addDays(state(caseData).removedOn, 30) : "");
  const isRemoved = caseData => !!state(caseData).removedOn;

  /** Grounds for a motion to remand: [{ id, label, why, jurisdictional }] */
  function remandGrounds(caseData) {
    const r = state(caseData), a = assess(caseData), out = [];
    if (!r.removedOn) return out;
    if (r.servedOn && r.removedOn > removeBy(caseData)) out.push({ id: "late", jurisdictional: false, label: "Removed late",
      why: `The notice of removal was filed more than 30 days after service (served ${long(r.servedOn)}, removed ${long(r.removedOn)}; ${LAW.time}).` });
    if (r.consented === false) out.push({ id: "consent", jurisdictional: false, label: "Not every defendant joined",
      why: `Every properly joined and served defendant must join in or consent to the removal (${LAW.consent}).` });
    if (a.basis.includes("diversity") && !a.basis.includes("question") && a.diversity.forumDefendant) out.push({ id: "forum", jurisdictional: false, label: "A defendant is from the state where the case was filed",
      why: `A case removable only on diversity can't be removed if a properly joined and served defendant is a citizen of the forum state (${LAW.forum}).` });
    if (!a.basis.length && (a.diversity.known || (Array.isArray(caseData.counts) && caseData.counts.length))) out.push({ id: "jurisdiction", jurisdictional: true, label: "No federal jurisdiction",
      why: `No count arises under federal law, and ${!a.diversity.known ? "diversity isn't shown" : !a.diversity.complete ? "there isn't complete diversity" : "the amount in controversy isn't more than $75,000"} (${LAW.question}; ${LAW.diversity}).` });
    return out;
  }

  /** What's still to fill in */
  function missing(caseData, { today = todayIso() } = {}) {
    const r = state(caseData), out = [];
    if (!r.servedOn) out.push("Enter the date the defendant was served; the 30 days to remove run from it.");
    const d = diversity(caseData);
    if (!d.known) out.push("Enter each side's state of citizenship (for a company: where it's incorporated and its principal place of business).");
    if (!r.forumState) out.push("Enter the state where the case was filed.");
    if (r.removedOn) {
      if (r.consented == null) out.push("Did every served defendant join in or consent to the removal?");
      const due = remandBy(caseData);
      if (due && today > due) out.push(`The 30 days for a motion to remand on a procedural defect ended ${long(due)}; lack of jurisdiction can still be raised (${LAW.remand}).`);
    }
    return out;
  }

  /** The motion to remand: the grounds picked, with the request for costs under § 1447(c) */
  function motionHtml(caseData, { role = "Plaintiff", other = "Defendant", grounds = null, costs = true } = {}) {
    const r = state(caseData), all = remandGrounds(caseData);
    const picked = grounds ? all.filter(g => grounds.includes(g.id)) : all;
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const heading = t => `<p style="text-align: center; font-weight: bold; margin: 12px 0 0;">${t}</p>`;
    return [
      p(`${esc(role)} moves the Court to remand this action to the state court from which it was removed, under ${LAW.remand}, and shows the following.`),
      heading("BACKGROUND"),
      p(`${esc(role)} filed this action in state court. ${r.servedOn ? `${esc(r.removedBy || other)} was served on ${esc(long(r.servedOn))}. ` : ""}${r.removedOn ? `${esc(r.removedBy || other)} filed a notice of removal on ${esc(long(r.removedOn))}.` : ""}`),
      heading("GROUNDS"),
      ...(picked.length ? picked.map((g, i) => p(`${i + 1}. <strong>${esc(g.label)}.</strong> ${esc(g.why)}`)) : [p("[State the grounds for remand.]")]),
      p(`The removing party bears the burden of showing that removal was proper, and doubts are resolved in favor of remand.`),
      heading("RELIEF REQUESTED"),
      p(`${esc(role)} asks the Court to remand this action${costs ? `, and to award ${esc(role)} the just costs and any actual expenses incurred as a result of the removal (${LAW.remand})` : ""}.`)
    ].join("");
  }

  function proposedOrderHtml(caseData, { role = "Plaintiff" } = {}) {
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    return [
      p(`Before the Court is ${esc(role)}'s motion to remand. Having considered the motion and the record, the Court GRANTS the motion.`),
      p(`This action is REMANDED to the court from which it was removed. The Clerk shall mail a certified copy of this order to the clerk of that court (${LAW.remand}).`),
      p(`SO ORDERED this ____ day of ______________, 20___.`),
      `<p style="margin: 36px 0 0 3.5in;">______________________________<br>United States District Judge</p>`
    ].join("");
  }

  /** Switch the case to federal court after removal, keeping the state court to switch back on remand */
  function switchToFederal(caseData, { district = "" } = {}) {
    const r = state(caseData), info = caseData.caseInfo || (caseData.caseInfo = {});
    if (str(info.jurisdiction) === "US") return { error: "The case is already set to federal court." };
    r.stateCourt = { jurisdiction: str(info.jurisdiction), courtType: str(info.courtType), county: str(info.county), courtDistrict: str(info.courtDistrict) };
    if (district) r.federalDistrict = str(district).trim().slice(0, 200);
    info.jurisdiction = "US"; info.courtType = "District Court"; info.county = r.federalDistrict || ""; info.courtDistrict = "";
    if (!r.removedOn) r.removedOn = todayIso();
    return { ok: true };
  }
  function switchBack(caseData) {
    const r = state(caseData), info = caseData.caseInfo || (caseData.caseInfo = {});
    if (!r.stateCourt) return { error: "There's no state court saved to go back to." };
    Object.assign(info, r.stateCourt);
    r.remandedOn = todayIso();
    r.stateCourt = null;
    return { ok: true };
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const r = caseData.removal;
    if (!r || typeof r !== "object") return [];
    const out = [];
    if (r.servedOn && !r.removedOn) {
      const due = removeBy(caseData);
      if (due >= today) out.push({ id: "removal-window", type: "event", kind: "removal", title: "Last day the defendant can remove to federal court", due,
        rule: `30 days from service (${LAW.time})`, steps: ["If the case is removed, enter the date; the 30 days for a motion to remand start then."], servedOn: r.servedOn, method: "", count: 1, done: false });
    }
    if (r.removedOn && !r.remandedOn) {
      const due = remandBy(caseData);
      if (due >= today) out.push({ id: "remand-motion", type: "motion", kind: "remand", title: "Motion to remand (procedural defects) due", due,
        rule: `30 days from the notice of removal (${LAW.remand})`, steps: ["Check the grounds: late, not every defendant joined, forum defendant, no jurisdiction.", "File the motion to remand in the federal court."], servedOn: r.removedOn, method: "", count: 1, done: false });
    }
    return out;
  }

  return { LAW, AMOUNT, state, set, federalClaims, diversity, assess, removeBy, remandBy, isRemoved, remandGrounds, missing, motionHtml, proposedOrderHtml, switchToFederal, switchBack, deadlineEntries };
});
