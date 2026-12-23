// Job discrimination: the agency charge and the right-to-sue deadline (#780). Most federal job discrimination claims
// (Title VII, the ADA, the ADEA, GINA) need a charge filed with the EEOC first: within 180 days of the act, or 300
// days where a state or local agency also enforces a law against it (42 U.S.C. § 2000e-5(e)(1)). A federal employee
// instead contacts an EEO counselor within 45 days (29 C.F.R. § 1614.105). Suit is due within 90 days of the
// right-to-sue notice (§ 2000e-5(f)(1)). The Equal Pay Act needs no charge. This keeps the acts and the charge, works
// out the deadlines, and drafts a timeline for the intake interview and a plain statement for the charge. Kept as:
//
//   caseData.agencyCharge = { employer, jobTitle, current, bases: [], stateAgency, federalEmployee, acts: [{ id, on, what, who }],
//                             filedOn, chargeNumber, rightToSueOn, suedOn }
//
// Pure logic with no DOM code, shared by the browser (window.AgencyCharge) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgencyCharge = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const truthy = v => v === true || v === "true" || v === "on";

  const BASES = {
    race: { label: "Race", law: "Title VII" }, color: { label: "Color", law: "Title VII" }, religion: { label: "Religion", law: "Title VII" },
    sex: { label: "Sex (including pregnancy, sexual orientation and gender identity)", law: "Title VII" }, nationalOrigin: { label: "National origin", law: "Title VII" },
    age: { label: "Age (40 or older)", law: "the Age Discrimination in Employment Act" }, disability: { label: "Disability", law: "the Americans with Disabilities Act" },
    genetic: { label: "Genetic information", law: "the Genetic Information Nondiscrimination Act" }, retaliation: { label: "Retaliation for complaining or taking part", law: "the law protecting the complaint" },
    equalPay: { label: "Unequal pay for equal work because of sex", law: "the Equal Pay Act" }
  };
  const CHARGE_DAYS = 180, STATE_DAYS = 300, FEDERAL_DAYS = 45, SUE_DAYS = 90;

  function state(caseData) {
    const s = caseData.agencyCharge && typeof caseData.agencyCharge === "object" && !Array.isArray(caseData.agencyCharge) ? caseData.agencyCharge : {};
    if (!Array.isArray(s.acts)) s.acts = [];
    if (!Array.isArray(s.bases)) s.bases = [];
    caseData.agencyCharge = s;
    return s;
  }
  const read = caseData => { const s = (caseData && caseData.agencyCharge) || {}; return { ...s, acts: Array.isArray(s.acts) ? s.acts : [], bases: Array.isArray(s.bases) ? s.bases : [] }; };

  function set(caseData, fields = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const s = state(caseData);
    for (const k of ["employer", "jobTitle", "chargeNumber"]) if (k in fields) s[k] = str(fields[k]).slice(0, 200);
    if ("current" in fields) s.current = !(fields.current === false || fields.current === "false");
    for (const k of ["stateAgency", "federalEmployee"]) if (k in fields) s[k] = truthy(fields[k]);
    if ("bases" in fields) {
      const list = (Array.isArray(fields.bases) ? fields.bases : [fields.bases]).map(str).filter(Boolean);
      const bad = list.find(b => !(b in BASES));
      if (bad) return { error: `Unknown basis ${bad}. Use ${Object.keys(BASES).join(", ")}.` };
      s.bases = [...new Set(list)];
    }
    for (const k of ["filedOn", "rightToSueOn", "suedOn"]) {
      if (!(k in fields)) continue;
      const v = str(fields[k]);
      if (v && !ISO.test(v)) return { error: `${k} must be a date (YYYY-MM-DD).` };
      s[k] = v;
    }
    return { state: s };
  }

  function addAct(caseData, { on, what, who = "" } = {}) {
    if (!ISO.test(str(on))) return { error: "When did it happen? Use YYYY-MM-DD." };
    if (!str(what)) return { error: "Say what happened." };
    const s = state(caseData);
    const id = `A${s.acts.reduce((m, a) => Math.max(m, Number(String(a.id).slice(1)) || 0), 0) + 1}`;
    const act = { id, on: str(on), what: str(what).slice(0, 600), who: str(who).slice(0, 200) };
    s.acts.push(act);
    s.acts.sort((a, b) => a.on.localeCompare(b.on));
    return { act };
  }
  function removeAct(caseData, id) {
    const s = state(caseData), n = s.acts.length;
    s.acts = s.acts.filter(a => a.id !== id);
    return s.acts.length < n;
  }

  /** Days allowed from an act: 45 for a federal employee's counselor contact, else 180 or 300 */
  const window_ = s => (s.federalEmployee ? FEDERAL_DAYS : s.stateAgency ? STATE_DAYS : CHARGE_DAYS);
  const onlyEqualPay = s => s.bases.length > 0 && s.bases.every(b => b === "equalPay");

  /** Each act with its last day and whether it's in time: [{ ...act, lastDay, inTime }] measured at filedOn or today */
  function acts(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), days = window_(s), at = ISO.test(str(s.filedOn)) ? s.filedOn : today;
    return s.acts.map(a => { const lastDay = addDays(a.on, days); return { ...a, lastDay, inTime: lastDay >= at }; });
  }

  /** { chargeDue, days, kind, suitDue } */
  function deadlines(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), list = acts(caseData, { today });
    const open = list.filter(a => a.lastDay >= today);
    return {
      days: window_(s),
      kind: s.federalEmployee ? "Contact an EEO counselor" : "File the charge",
      chargeDue: s.filedOn || onlyEqualPay(s) ? "" : (open[0] && open[0].lastDay) || "",
      lastChance: s.filedOn || onlyEqualPay(s) ? "" : (list.length ? list[list.length - 1].lastDay : ""),
      suitDue: ISO.test(str(s.rightToSueOn)) && !s.suedOn ? addDays(s.rightToSueOn, SUE_DAYS) : ""
    };
  }

  function checklist(caseData) {
    const s = read(caseData);
    return [
      { text: "Employer and what the discrimination was based on", done: !!s.employer && s.bases.length > 0 },
      { text: "Each act written down with its date", done: s.acts.length > 0 },
      { text: s.federalEmployee ? "EEO counselor contacted" : "Charge filed with the EEOC or the state agency", done: !!s.filedOn || onlyEqualPay(s) },
      { text: "Right-to-sue notice received (date written down)", done: !!s.rightToSueOn },
      { text: "Suit filed within 90 days of the notice", done: !!s.suedOn }
    ];
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), out = [], d = deadlines(caseData, { today }), list = acts(caseData, { today });
    if (s.bases.includes("equalPay")) out.push("An Equal Pay Act claim can go straight to court without a charge, within 2 years (3 if willful); a Title VII pay claim still needs one.");
    const late = list.filter(a => !a.inTime);
    if (late.length && !onlyEqualPay(s)) out.push(`${late.length === list.length ? "Every act" : `${late.length} of the acts`} may be past the ${d.days}-day window${s.filedOn ? " when the charge was filed" : ""}. A hostile work environment can count as one ongoing practice if at least one act is inside it; separate acts like a firing or a denied promotion each have their own deadline.`);
    if (d.chargeDue) out.push(`${d.kind} by ${longDate(d.chargeDue)} to keep the earliest act still in time${d.lastChance && d.lastChance !== d.chargeDue ? `, and no later than ${longDate(d.lastChance)} for the most recent` : ""}.${s.federalEmployee ? " Federal employees go through their agency's EEO office, not a charge with the EEOC." : s.stateAgency ? "" : " If your state or city has an agency that enforces a law against this kind of discrimination, the window is usually 300 days; check."}`);
    if (s.filedOn && !s.rightToSueOn) {
      if (s.bases.includes("age")) out.push("For an age claim you can sue 60 days after filing the charge without waiting for a notice (still within 90 days of one if it comes).");
      if (addDays(s.filedOn, 180) <= today) out.push("It's been 180 days since the charge was filed: you can ask the EEOC for a right-to-sue notice.");
    }
    if (d.suitDue) out.push(d.suitDue >= today ? `File suit by ${longDate(d.suitDue)}: ${SUE_DAYS} days from receiving the right-to-sue notice. Courts are strict about this.` : `The ${SUE_DAYS} days to sue after the notice ended ${longDate(d.suitDue)}.`);
    return out;
  }

  /** The acts as a table for the intake interview */
  function timelineHtml(caseData) {
    const s = read(caseData), cell = "border: 1px solid #000; padding: 4px 6px; vertical-align: top;";
    return `<p><strong>Employer:</strong> ${esc(s.employer || "[employer]")}</p><p><strong>Based on:</strong> ${esc(s.bases.map(b => BASES[b].label).join("; ") || "[basis]")}</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 11pt;"><tr><th style="${cell}">Date</th><th style="${cell}">What happened</th><th style="${cell}">Who</th></tr>${s.acts.map(a => `<tr><td style="${cell}">${esc(longDate(a.on))}</td><td style="${cell}">${esc(a.what)}</td><td style="${cell}">${esc(a.who)}</td></tr>`).join("")}</table>`;
  }

  /** A plain statement for the charge, in the first person */
  function statementHtml(caseData) {
    const s = read(caseData);
    const bases = s.bases.filter(b => b !== "equalPay");
    const laws = [...new Set(bases.map(b => BASES[b].law))].filter(l => l !== "the law protecting the complaint");
    const p = t => `<p>${t}</p>`;
    return [
      p(`I ${s.current === false ? "was" : "am"} employed by ${esc(s.employer || "[employer]")}${s.jobTitle ? ` as ${esc(s.jobTitle)}` : ""}.`),
      ...s.acts.map(a => p(`On ${esc(longDate(a.on))}, ${esc(a.what.replace(/\.$/, ""))}${a.who ? ` (${esc(a.who)})` : ""}.`)),
      p(`I believe I have been discriminated against because of my ${esc(bases.filter(b => b !== "retaliation").map(b => BASES[b].label.replace(/ \(.*\)$/, "").toLowerCase()).join(", ") || "[basis]")}${bases.includes("retaliation") ? `${bases.length > 1 ? "," : ""} and in retaliation for opposing discrimination or taking part in a complaint` : ""}${laws.length ? `, in violation of ${esc(laws.join(" and "))}` : ""}.`)
    ].join("");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), d = deadlines(caseData, { today }), out = [];
    if (d.chargeDue) out.push({ id: "agency-charge", type: "filing", kind: "agency-charge", title: s.federalEmployee ? "Contact an EEO counselor" : "File the discrimination charge (EEOC or state agency)", due: d.chargeDue,
      rule: s.federalEmployee ? `${FEDERAL_DAYS} days from the act (29 C.F.R. § 1614.105)` : `${d.days} days from the act (42 U.S.C. § 2000e-5(e)(1))`, steps: ["Start the inquiry online, by phone or in person.", "Bring the timeline and names of witnesses."], servedOn: "", method: "", count: 1, done: false });
    if (d.suitDue && d.suitDue >= addDays(today, -30)) out.push({ id: "agency-suit", type: "filing", kind: "right-to-sue", title: "File suit after the right-to-sue notice", due: d.suitDue,
      rule: `${SUE_DAYS} days from receiving the notice (42 U.S.C. § 2000e-5(f)(1))`, steps: ["File the complaint in court with a copy of the notice.", "Ask about a fee waiver if needed."], servedOn: s.rightToSueOn, method: "", count: 1, done: false });
    return out;
  }

  return { BASES, CHARGE_DAYS, STATE_DAYS, FEDERAL_DAYS, SUE_DAYS, state, read, set, addAct, removeAct, acts, deadlines, checklist, warnings, timelineHtml, statementHtml, deadlineEntries };
});
