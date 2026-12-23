// Default judgment path (issue #454): when we're the plaintiff, the complaint was served (service log) and the answer
// deadline has passed with no answer, the steps toward a default: entry of default, the military-service
// affidavit, then the request or motion for default judgment. The steps follow the court's rules where they're on
// record here (entered from memory and marked to check); elsewhere they're the general steps with no rule cited.
// If an answer arrives, the path closes and the steps are marked as not needed.
//
//   caseData.defaultPath = { entryRequested, entered, military, judgmentMoved }   (ISO dates the person records)
//
// Pure logic with no DOM code, shared by the browser (window.DefaultJudgment) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DefaultJudgment = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => (isNode ? require(file) : self[name]);
  const rules = () => need("DeadlineRules", "./deadline-rules");
  const juris = () => need("Jurisdictions", "./jurisdictions");
  const side = () => need("PartySide", "./party-side");
  const docs = () => need("CaseDocs", "./case-documents");
  const damages = () => need("Damages", "./damages");
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  // How default works where the rule is on record here. All entered from memory: shown with "check the rule".
  const RULES = {
    GA: {
      automatic: true, openDays: 15,
      entry: { cite: "O.C.G.A. § 9-11-55(a)", text: "In Georgia the case goes into default on its own when no answer is filed in time. The defendant can still open the default as a matter of right by filing defenses within 15 days after the day of default and paying costs." },
      judgment: { cite: "O.C.G.A. § 9-11-55(a)", text: "After the 15 days, you can ask for judgment by default. Damages that aren't a fixed sum (unliquidated) still have to be proved, usually at a hearing." }
    },
    US: {
      entry: { cite: "Fed. R. Civ. P. 55(a)", text: "Ask the clerk to enter the defendant's default, with an affidavit or declaration showing they were served and haven't answered." },
      judgment: { cite: "Fed. R. Civ. P. 55(b)", text: "The clerk can enter judgment for a sum certain (a fixed amount you can compute) against a defendant who isn't a minor or incompetent; otherwise you move the court for default judgment, which may hold a hearing on damages." }
    },
    FL: {
      entry: { cite: "Fla. R. Civ. P. 1.500(a)", text: "Ask the clerk to enter a default when the defendant hasn't filed or served any paper in the case." },
      judgment: { cite: "Fla. R. Civ. P. 1.500(e)", text: "Then ask for final judgment by default; damages that aren't liquidated are set by the court, often at a hearing." }
    }
  };
  const GENERAL = {
    entry: { cite: "", text: "Ask the clerk to enter the defendant's default, showing the date they were served and that no answer was filed in time. Check your court's rule on default for the exact steps." },
    judgment: { cite: "", text: "Then ask for a default judgment. A fixed sum can sometimes be entered by the clerk; other damages are usually proved at a hearing. Check your court's rule." }
  };
  // The Servicemembers Civil Relief Act applies in every U.S. court
  const MILITARY = { cite: "50 U.S.C. § 3931", text: "Before a default judgment, you file an affidavit or declaration saying whether the defendant is in military service. The Defense Department's SCRA website lets you check by name and date of birth or Social Security number." };

  function stateOf(caseData) {
    if (!caseData.defaultPath || typeof caseData.defaultPath !== "object") caseData.defaultPath = {};
    return caseData.defaultPath;
  }
  function rulesFor(caseData) {
    const J = juris();
    const j = J.forCase(caseData);
    const id = j && (j.id === "US" || /federal/i.test(str(j.name))) ? "US" : str(j && j.id).toUpperCase();
    return { ...(RULES[id] || GENERAL), id: RULES[id] ? id : "", known: !!RULES[id] };
  }

  /** Service of the complaint by us, earliest per party: [{ party, on, proof }] */
  function served(caseData) {
    const by = new Map();
    (Array.isArray(caseData.service) ? caseData.service : [])
      .filter(s => s && s.direction !== "on-us" && s.kind === "complaint" && ISO.test(str(s.on).slice(0, 10)))
      .forEach(s => {
        const party = str(s.party) || str((caseData.caseInfo || {}).defendant) || "Defendant";
        const on = str(s.on).slice(0, 10);
        if (!by.has(party) || on < by.get(party).on) by.set(party, { party, on, proof: str(s.proof), method: str(s.method), id: str(s.id) });
      });
    return [...by.values()].sort((a, b) => a.on.localeCompare(b.on));
  }

  /** Whether their answer is in: an answer document, the answer recorded as received, or a docket entry for it */
  function answered(caseData) {
    if (docs().ofKind(caseData, "answer").length) return "The answer is in the case.";
    if ((caseData.caseInfo || {}).answerReceived) return "The answer is recorded as received.";
    const entry = ((caseData.docketWatch || {}).entries || []).find(e => e && /\banswer\b/i.test(str(e.text)) && !/\b(extension|extend|time to answer)\b/i.test(str(e.text)));
    if (entry) return `The docket shows an answer${entry.date ? ` on ${entry.date}` : ""}.`;
    return "";
  }

  const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  /**
   * Where the case stands: { applies, reason, closed, served, due, missed, rules, steps: [{ id, title, detail, cite, done, notNeeded, when }] }
   * `applies` is false when we aren't the plaintiff or nothing is recorded as served.
   */
  function status(caseData, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const c = caseData || {};
    const plaintiff = side().ourSide(c.partyRole) === side().PLAINTIFF;
    if (!plaintiff) return { applies: false, reason: "Default against the other side is for the plaintiff's side.", steps: [] };
    const list = served(c);
    if (!list.length) return { applies: false, reason: "No service of the complaint is recorded in the service log yet.", steps: [] };
    const R = rules();
    const period = R.periodFor(c, "answer");
    const dues = list.map(s => {
      const r = period.days ? R.compute({ servedOn: s.on, days: period.days, cite: period.cite, then: period.then, unchecked: period.unchecked }) : null;
      return { ...s, due: r ? r.due : "", steps: r ? r.steps : [] };
    });
    const ext = str((c.caseInfo || {}).answerExtendedTo);
    const due = ext && ISO.test(ext) ? ext : dues.map(d => d.due).filter(Boolean).sort().pop() || "";
    const answer = answered(c);
    const missed = !!due && today > due && !answer;
    const rr = rulesFor(c);
    const st = stateOf(c);
    const closed = !!answer;
    const openUntil = rr.automatic && due ? addDays(due, rr.openDays) : "";
    const steps = [
      { id: "wait", title: due ? `Answer due ${R.pretty(due)}` : "Answer due date unknown",
        detail: due ? `Counted from service on ${R.pretty(dues[dues.length - 1].on)}${ext ? "; extended" : ""}.` : "This court's answer period isn't on record here; check the summons or the rules.",
        cite: period.cite || "", done: missed || closed },
      { id: "entry", title: rr.automatic ? "Default (automatic here)" : "Ask the clerk to enter default", detail: `${rr.entry.text}${openUntil ? ` That window runs through ${R.pretty(openUntil)}.` : ""}`,
        cite: rr.entry.cite, done: rr.automatic ? (missed && today > openUntil) : !!st.entered, when: str(st.entered || st.entryRequested), template: rr.automatic ? "" : "request-for-entry-of-default" },
      { id: "military", title: "Affidavit about military service", detail: MILITARY.text, cite: MILITARY.cite, done: !!st.military, when: str(st.military) },
      { id: "judgment", title: "Ask for default judgment", detail: rr.judgment.text, cite: rr.judgment.cite, done: !!st.judgmentMoved, when: str(st.judgmentMoved), template: "motion-for-default-judgment" }
    ].map(s => ({ ...s, notNeeded: closed && s.id !== "wait" }));
    return { applies: true, closed, answer, served: dues, due, missed, openUntil, rules: rr, unchecked: true, steps };
  }

  /** What the drafts fill in: the service, the missed deadline and the damages */
  function draftData(caseData, { today, labelOf = () => "" } = {}) {
    const s = status(caseData, { today });
    const D = damages();
    const lines = D.kept(caseData);
    const t = lines.length ? D.totals(caseData, today) : null;
    return {
      status: s,
      served: (s.served || []).map(x => ({ party: x.party, on: x.on, onText: rules().pretty(x.on), proof: x.proof ? str(labelOf(x.proof)) : "", due: x.due, dueText: x.due ? rules().pretty(x.due) : "" })),
      dueText: s.due ? rules().pretty(s.due) : "",
      damages: t ? { lines: lines.map(l => ({ category: l.category, description: l.description, amount: l.amount, cite: l.cite })), principal: t.principal, interest: t.interest, total: t.total } : null,
      entryCite: s.rules ? s.rules.entry.cite : "", judgmentCite: s.rules ? s.rules.judgment.cite : "", automatic: !!(s.rules && s.rules.automatic)
    };
  }

  /** Records a step's date: "entryRequested" | "entered" | "military" | "judgmentMoved" */
  function mark(caseData, key, date) {
    if (!["entryRequested", "entered", "military", "judgmentMoved"].includes(key)) return false;
    const st = stateOf(caseData);
    st[key] = ISO.test(str(date)) ? str(date) : "";
    return true;
  }

  return { RULES, GENERAL, MILITARY, served, answered, status, draftData, mark, rulesFor };
});
