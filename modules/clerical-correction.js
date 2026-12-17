// Fix a clerical mistake in a judgment or order (#752). A typo in a judgment (a wrong name, amount, date or case
// number) that doesn't match what the court decided can be corrected at any time, on motion or by the court itself
// (Fed. R. Civ. P. 60(a); O.C.G.A. § 9-11-60(g)). In federal court, once an appeal is docketed and while it's pending,
// the correction needs the appellate court's leave. A change of substance isn't clerical: it needs a motion to alter
// or amend, for new trial or for relief, each with its own deadline. This lists each mistake with what it says, what
// it should say and the record that shows the right value, flags ones that look substantive, and drafts the motion
// and a proposed corrected order. Pure logic shared with the tests; the window is open-clerical-correction.js.
//   caseData.clericalCorrection = { rulingId, title, enteredOn, mistakes: [{ id "K1", says, should, source }],
//     appealDocketedOn, appealDecided, filedOn, outcome }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ClericalCorrection = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isGA = law => str(law).toUpperCase() === "GA";
  const rule = law => (isGA(law) ? "O.C.G.A. § 9-11-60(g)" : "Fed. R. Civ. P. 60(a)");
  const OUTCOMES = { "": "No ruling yet", corrected: "Corrected", denied: "Denied" };

  const raw = c => (c && c.clericalCorrection && typeof c.clericalCorrection === "object" ? c.clericalCorrection : {});
  const cleanM = m => ({ id: str(m.id), says: str(m.says).slice(0, 1000), should: str(m.should).slice(0, 1000), source: str(m.source).slice(0, 500) });
  /** Read-only, normalized. */
  function state(caseData) {
    const r = raw(caseData);
    return { rulingId: str(r.rulingId), title: str(r.title).slice(0, 300), enteredOn: iso(r.enteredOn),
      mistakes: (Array.isArray(r.mistakes) ? r.mistakes : []).filter(m => m && m.id).map(cleanM),
      appealDocketedOn: iso(r.appealDocketedOn), appealDecided: !!r.appealDecided, filedOn: iso(r.filedOn), outcome: OUTCOMES[r.outcome] != null ? str(r.outcome) : "" };
  }
  const save = (caseData, st) => { caseData.clericalCorrection = st; return st; };
  /** Sets the order fields; rulingId copies the title and date from the case's rulings when they're blank. */
  function set(caseData, fields = {}) {
    const st = state(caseData);
    if ("rulingId" in fields) {
      st.rulingId = str(fields.rulingId);
      const r = (Array.isArray(caseData.rulings) ? caseData.rulings : []).find(x => x && x.id === st.rulingId);
      if (r) { st.title = str(r.title); st.enteredOn = iso(r.enteredOn); }
    }
    if ("title" in fields) st.title = str(fields.title).slice(0, 300);
    for (const k of ["enteredOn", "appealDocketedOn", "filedOn"]) if (k in fields) st[k] = iso(fields[k]);
    if ("appealDecided" in fields) st.appealDecided = !!fields.appealDecided;
    if ("outcome" in fields && OUTCOMES[fields.outcome] != null) st.outcome = str(fields.outcome);
    return save(caseData, st);
  }
  function addMistake(caseData, fields = {}) {
    if (!str(fields.says) || !str(fields.should)) return { error: "Say what it says now and what it should say." };
    const st = state(caseData), n = st.mistakes.reduce((m, x) => Math.max(m, Number(x.id.replace(/\D/g, "")) || 0), 0) + 1;
    const m = cleanM({ ...fields, id: `K${n}` });
    st.mistakes.push(m); save(caseData, st);
    return { mistake: m };
  }
  function editMistake(caseData, id, fields = {}) {
    const st = state(caseData), i = st.mistakes.findIndex(m => m.id === id);
    if (i < 0) return { error: `No mistake ${id}.` };
    st.mistakes[i] = cleanM({ ...st.mistakes[i], ...fields, id });
    save(caseData, st);
    return { mistake: st.mistakes[i] };
  }
  function removeMistake(caseData, id) { const st = state(caseData); st.mistakes = st.mistakes.filter(m => m.id !== id); save(caseData, st); }

  const SUBSTANCE = /\b(liab\w*|dismiss\w*|grant\w*|den(y|ied|ies)|prejudice|interest|fees?|costs?|punitive|award\w*|judgment (for|against)|in favor of|reverse\w*|vacate\w*|injunct\w*|jointly|severally)\b/i;
  const words = t => new Set(str(t).toLowerCase().split(/[^a-z0-9$.,]+/).filter(Boolean));
  /** Each mistake with flags: substantive-looking changes and ones with no record source. */
  function review(caseData) {
    return state(caseData).mistakes.map(m => {
      const flags = [], a = words(m.says), b = words(m.should);
      const added = [...b].filter(w => !a.has(w)).join(" "), removed = [...a].filter(w => !b.has(w)).join(" ");
      if (SUBSTANCE.test(added) || SUBSTANCE.test(removed)) flags.push("This looks like a change to what the court decided, not a typo. That usually needs a motion to alter or amend, for new trial or for relief, with a short deadline.");
      if (b.size > a.size + 12) flags.push("This adds a lot of new text. A clerical fix corrects what was written to match what was decided; it doesn't add new terms.");
      if (!m.source) flags.push("Cite where the record shows the right value (the verdict form, the hearing transcript, the complaint's caption, the court's oral ruling).");
      return { ...m, flags, ok: !flags.length };
    });
  }

  function warnings(caseData, { law = "US" } = {}) {
    const st = state(caseData), rv = review(caseData), out = [];
    if (!st.title) out.push("Pick the order or judgment that has the mistake.");
    if (!st.mistakes.length) out.push("Add each mistake: what it says, what it should say, and where the record shows the right value.");
    if (rv.some(r => r.flags.some(f => /change to what the court decided/.test(f)))) out.push("Some changes look substantive. Those need a motion for new trial, to alter or amend, or to reconsider, and their deadlines are short.");
    if (!isGA(law) && st.appealDocketedOn && !st.appealDecided) out.push("An appeal is docketed. While it's pending, the trial court can correct a clerical mistake only with the appellate court's leave (Fed. R. Civ. P. 60(a)). Ask the court of appeals first, or ask the trial court to say it would make the correction.");
    else if (isGA(law) && st.appealDocketedOn && !st.appealDecided) out.push("An appeal is docketed. Check whether the trial court can still act on this while the appeal is pending, or raise it with the appellate court.");
    out.push(`${rule(law)} lets the court correct clerical mistakes at any time. There's no deadline, but ask promptly: a wrong name or amount can block collection or recording.`);
    out.push("This is information, not legal advice.");
    return out;
  }

  const noun = st => (/judgment/i.test(st.title) ? "judgment" : "order");
  const list = st => st.mistakes.map((m, i) => `<p style="text-indent: 0.5in;">(${String.fromCharCode(97 + (i % 26))}) Where the ${noun(st)} reads "${esc(m.says)}," it should read "${esc(m.should)}."${m.source ? ` The correct value appears in ${esc(m.source.replace(/[.\s]+$/, ""))}.` : ""}</p>`).join("");
  function motionHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const st = state(caseData);
    const what = `the ${esc(st.title || "[order]")}${st.enteredOn ? ` entered on ${esc(st.enteredOn)}` : ""}`;
    return [`<p style="text-indent: 0.5in;">${esc(party)} moves under ${esc(rule(law))} to correct clerical mistakes in ${what}, and shows the Court as follows.</p>`,
      `<p style="text-indent: 0.5in;">1. ${what.charAt(0).toUpperCase() + what.slice(1)} contains the following mistakes arising from oversight or omission, which do not reflect what the Court decided:</p>`,
      list(st),
      `<p style="text-indent: 0.5in;">2. Correcting them does not change the substance of the Court's ruling.${!isGA(law) && st.appealDocketedOn && !st.appealDecided ? " An appeal has been docketed; leave of the appellate court has been or will be sought." : ""}</p>`,
      `<p style="text-indent: 0.5in;">WHEREFORE, ${esc(party)} asks the Court to enter the attached corrected order.</p>`].join("");
  }
  function orderHtml(caseData) {
    const st = state(caseData);
    return [`<p style="text-indent: 0.5in;">On motion to correct clerical mistakes, the Court finds that ${`the ${esc(st.title || "[order]")}${st.enteredOn ? ` entered on ${esc(st.enteredOn)}` : ""}`} contains the following clerical mistakes, which are corrected as follows:</p>`,
      list(st),
      `<p style="text-indent: 0.5in;">In all other respects the ${noun(st)} remains unchanged.</p>`,
      `<p style="text-indent: 0.5in;">SO ORDERED this ____ day of ______________, 20___.</p>`,
      `<p style="margin-left: 3.5in;">______________________________<br>Judge</p>`].join("");
  }

  return { OUTCOMES, rule, state, set, addMistake, editMistake, removeMistake, review, warnings, motionHtml, orderHtml };
});
