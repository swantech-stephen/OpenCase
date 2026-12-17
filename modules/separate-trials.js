// Separate trials: bifurcate issues or claims (#753). The court can try issues or claims separately to avoid prejudice,
// to avoid confusing the jury, or to save time (Fed. R. Civ. P. 42(b); O.C.G.A. § 9-11-42(b)), keeping any right to a
// jury. In Georgia, when punitive damages are claimed, the jury first decides whether to award them and the amount is
// tried afterward (O.C.G.A. § 51-12-5.1(d)). This builds a phase plan from a preset (liability then damages,
// punitive damages, a counterclaim), lets the person assign the counts and witnesses to each phase and give reasons,
// warns about witnesses needed twice, and drafts the motion. Pure logic shared with the tests; the window is
// open-separate-trials.js.
//   caseData.separateTrials = { preset, phases: [{ id "P1", name, issues, counts: [countId], witnesses: [personId] }],
//     reasons: { prejudice, confusion, efficiency }, filedOn, ruling }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SeparateTrials = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isGA = law => str(law).toUpperCase() === "GA";
  const rule = law => (isGA(law) ? "O.C.G.A. § 9-11-42(b)" : "Fed. R. Civ. P. 42(b)");
  const clause = v => str(v).replace(/[.\s]+$/, "");

  const PRESETS = {
    "liability-damages": { label: "Liability first, then damages", phases: [
      { name: "Phase 1: Liability", issues: "Whether the defendant is liable on each claim." },
      { name: "Phase 2: Damages", issues: "The amount of damages, tried only if liability is found." }] },
    punitive: { label: "Punitive damages separately", phases: [
      { name: "Phase 1: Liability, compensatory damages and whether to award punitive damages", issues: "Liability, compensatory damages, and whether punitive damages should be awarded." },
      { name: "Phase 2: Amount of punitive damages", issues: "The amount of punitive damages, including evidence of the defendant's financial condition." }] },
    counterclaim: { label: "A counterclaim separately", phases: [
      { name: "Trial 1: The claims", issues: "The plaintiff's claims." },
      { name: "Trial 2: The counterclaim", issues: "The defendant's counterclaim." }] },
    custom: { label: "Something else", phases: [{ name: "Phase 1", issues: "" }, { name: "Phase 2", issues: "" }] }
  };
  const RULINGS = { "": "No ruling yet", granted: "Granted", denied: "Denied", partial: "Granted in part" };
  const REASONS = { prejudice: "Avoid unfair prejudice", confusion: "Avoid confusing the jury", efficiency: "Save time (one phase may end the case)" };

  const raw = c => (c && c.separateTrials && typeof c.separateTrials === "object" ? c.separateTrials : {});
  const ids = v => (Array.isArray(v) ? [...new Set(v.map(str).filter(Boolean))] : []);
  const cleanP = p => ({ id: str(p.id), name: str(p.name).slice(0, 200), issues: str(p.issues).slice(0, 2000), counts: ids(p.counts), witnesses: ids(p.witnesses) });
  /** Read-only, normalized. */
  function state(caseData) {
    const r = raw(caseData), rs = r.reasons && typeof r.reasons === "object" ? r.reasons : {};
    return { preset: PRESETS[r.preset] ? r.preset : "", phases: (Array.isArray(r.phases) ? r.phases : []).filter(p => p && p.id).map(cleanP),
      reasons: Object.fromEntries(Object.keys(REASONS).map(k => [k, str(rs[k]).slice(0, 2000)])), filedOn: iso(r.filedOn), ruling: RULINGS[r.ruling] != null ? str(r.ruling) : "" };
  }
  const save = (caseData, st) => { caseData.separateTrials = st; return st; };

  const counts = c => (Array.isArray(c && c.counts) ? c.counts : []).filter(x => x && x.id);
  const people = c => (Array.isArray(c && c.people) ? c.people : []).filter(p => p && p.id && !p.proposed && /witness|expert|party/i.test(str(p.role)));
  const isOurs = (c, x) => str(x.servedBy || "plaintiff").toLowerCase() === "plaintiff";
  const claimsPunitive = c => counts(c).some(x => /punitive/i.test(`${x.title} ${x.description}`)) || !!(c && c.verdictForm && c.verdictForm.punitive);

  /** Starts a plan from a preset; counts are assigned where the preset says (claims vs counterclaim), witnesses to every phase. */
  function usePreset(caseData, preset) {
    if (!PRESETS[preset]) return { error: "Pick a kind of separation." };
    const st = state(caseData), all = counts(caseData), w = people(caseData).map(p => p.id);
    st.preset = preset;
    st.phases = PRESETS[preset].phases.map((p, i) => cleanP({ id: `P${i + 1}`, ...p,
      counts: preset === "counterclaim" ? all.filter(x => (i === 0) === isOurs(caseData, x)).map(x => x.id) : all.map(x => x.id), witnesses: w }));
    return { plan: save(caseData, st) };
  }
  function setPhase(caseData, id, fields = {}) {
    const st = state(caseData), i = st.phases.findIndex(p => p.id === id);
    if (i < 0) return { error: `No phase ${id}.` };
    st.phases[i] = cleanP({ ...st.phases[i], ...fields, id });
    save(caseData, st);
    return { phase: st.phases[i] };
  }
  /** Adds or removes a count or witness from a phase. */
  function toggle(caseData, id, kind, itemId, on) {
    const st = state(caseData), p = st.phases.find(x => x.id === id);
    if (!p || !["counts", "witnesses"].includes(kind)) return { error: `No phase ${id}.` };
    const s = new Set(p[kind]);
    if (on) s.add(str(itemId)); else s.delete(str(itemId));
    return setPhase(caseData, id, { [kind]: [...s] });
  }
  function set(caseData, fields = {}) {
    const st = state(caseData);
    if (fields.reasons && typeof fields.reasons === "object") for (const k of Object.keys(REASONS)) if (k in fields.reasons) st.reasons[k] = str(fields.reasons[k]).slice(0, 2000);
    if ("filedOn" in fields) st.filedOn = iso(fields.filedOn);
    if ("ruling" in fields && RULINGS[fields.ruling] != null) st.ruling = str(fields.ruling);
    return save(caseData, st);
  }

  function warnings(caseData, { law = "US" } = {}) {
    const st = state(caseData), out = [], ppl = new Map(people(caseData).map(p => [p.id, p.name]));
    if (!st.phases.length) out.push("Pick how to split the trial to start a plan.");
    if (isGA(law) && claimsPunitive(caseData) && st.preset === "punitive") out.push("In Georgia the amount of punitive damages is already tried in a second phase (O.C.G.A. § 51-12-5.1(d)). You may not need a motion for that part; say so in the pretrial order.");
    if (!Object.values(st.reasons).some(Boolean) && st.phases.length) out.push("Give at least one reason: what unfair prejudice or confusion a single trial would cause, or how one phase could end the case.");
    if (st.phases.length >= 2) {
      const twice = [...ppl.keys()].filter(id => st.phases.filter(p => p.witnesses.includes(id)).length > 1);
      if (twice.length) out.push(`${twice.length === 1 ? "1 witness is" : `${twice.length} witnesses are`} in more than one phase (${twice.slice(0, 5).map(id => ppl.get(id)).join(", ")}${twice.length > 5 ? ", ..." : ""}). That's fine if needed, but courts weigh repeated testimony against the benefit of splitting.`);
      const none = counts(caseData).filter(x => !st.phases.some(p => p.counts.includes(x.id)));
      if (none.length) out.push(`Not in any phase: ${none.map(x => x.title || x.id).join("; ")}.`);
    }
    out.push(`${rule(law)} leaves this to the court's discretion. The same jury usually hears every phase, and the right to a jury trial is kept.`);
    out.push("This is information, not legal advice.");
    return out;
  }

  function planText(caseData) {
    const st = state(caseData), cs = new Map(counts(caseData).map(x => [x.id, x.title || x.id])), ppl = new Map(people(caseData).map(p => [p.id, p.name]));
    return st.phases.map(p => [p.name, p.issues ? `Issues: ${p.issues}` : "", p.counts.length ? `Claims: ${p.counts.map(i => cs.get(i) || i).join("; ")}` : "", p.witnesses.length ? `Witnesses: ${p.witnesses.map(i => ppl.get(i) || i).join(", ")}` : ""].filter(Boolean).join("\n")).join("\n\n");
  }

  function motionHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const st = state(caseData), cs = new Map(counts(caseData).map(x => [x.id, x.title || x.id]));
    const reasons = Object.entries(st.reasons).filter(([, v]) => v);
    let n = 1;
    const p = [`<p style="text-indent: 0.5in;">${esc(party)} moves under ${esc(rule(law))} for separate trials as set out below, and shows the Court as follows.</p>`];
    p.push(`<p style="text-indent: 0.5in;">${n++}. ${esc(party)} asks that the trial proceed in ${st.phases.length} phases before the same jury:</p>`);
    for (const ph of st.phases) p.push(`<p style="margin-left: 0.5in;"><strong>${esc(ph.name)}.</strong> ${esc(clause(ph.issues) || "[Issues]")}.${ph.counts.length && ph.counts.length < counts(caseData).length ? ` Claims: ${esc(ph.counts.map(i => cs.get(i) || i).join("; "))}.` : ""}</p>`);
    const LEAD = { prejudice: "A single trial would cause unfair prejudice", confusion: "A single trial would risk confusing the jury", efficiency: "Separate trials will save time" };
    for (const [k, v] of reasons) p.push(`<p style="text-indent: 0.5in;">${n++}. ${LEAD[k]}: ${esc(clause(v))}.</p>`);
    if (isGA(law) && claimsPunitive(caseData)) p.push(`<p style="text-indent: 0.5in;">${n++}. Under O.C.G.A. § 51-12-5.1(d), the amount of any punitive damages is to be tried after the jury decides whether punitive damages should be awarded.</p>`);
    p.push(`<p style="text-indent: 0.5in;">${n++}. Separate trials will not prejudice any party, and every party's right to a jury trial is preserved.</p>`);
    p.push(`<p style="text-indent: 0.5in;">WHEREFORE, ${esc(party)} asks the Court to order separate trials as set out above and to grant such other relief as is just.</p>`);
    return p.join("");
  }

  return { PRESETS, RULINGS, REASONS, rule, state, usePreset, setPhase, toggle, set, claimsPunitive, warnings, planText, motionHtml };
});
