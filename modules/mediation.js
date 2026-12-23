// Mediation (#530): the private prep sheet (outcomes, chances, costs to trial, walk-away number, their likely
// arguments, questions for the mediator) and a log of sessions. The confidential mediation statement itself is
// drafted by Settlement (open-settlement.js). Pure logic, shared with Node tests; the window is open-mediation.js.
//   caseData.mediation = { date, mediator, place, prep: { best, likely, worst, chance, costsToTrial, walkAway, notes },
//                          sessions: [{ id, date, result, next, notes }],   (money in cents, as in damages.js)
//                          kind: "mediation"|"conference", statementDue, orderNotes, authority, decider }
// A court-ordered settlement conference (#754) uses the same sheet, plus a checklist of what the order asks for.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Mediation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const damages = () => (isNode ? require("./damages") : self.Damages);
  const settlement = () => (isNode ? require("./settlement") : self.Settlement);
  const timeCosts = () => (isNode ? require("./time-costs") : self.TimeCosts);
  const str = v => (v == null ? "" : String(v)).trim();
  const cents = v => (typeof v === "number" ? Math.round(v) : damages().parseAmount(str(v)) || 0);

  const RESULTS = { settled: "Settled", impasse: "No agreement (impasse)", continued: "Continued to another session", partial: "Settled in part" };
  const QUESTIONS = [
    "What does the other side see as the weakest part of my case?",
    "Is their last number their real bottom line, or room to move?",
    "What do they need besides money (timing, confidentiality, no admission)?",
    "If we don't settle today, what happens next and when?",
    "Can the agreement be written up and signed before we leave?"
  ];
  const KINDS = { mediation: "Mediation", conference: "Settlement conference (court-ordered)" };
  const BRING = [
    "The offers so far and your last number (Offers)",
    "Your damages summary with the receipts or records behind it",
    "The few exhibits that matter most",
    "Your calendar, to set dates if the case doesn't settle",
    "The terms you'd need in writing (payment date, release, confidentiality, dismissal)"
  ];
  const NOTE = "These numbers are your own estimates, kept private. They are not a prediction or legal advice.";

  function state(caseData) {
    const m = caseData.mediation && typeof caseData.mediation === "object" && !Array.isArray(caseData.mediation) ? caseData.mediation : {};
    m.prep = m.prep && typeof m.prep === "object" ? m.prep : {};
    m.sessions = Array.isArray(m.sessions) ? m.sessions.filter(s => s && typeof s === "object") : [];
    caseData.mediation = m;
    return m;
  }

  /** Saves the meeting details and the prep sheet; money fields take "$1,200" or cents */
  function setPrep(caseData, fields = {}) {
    const m = state(caseData);
    ["date", "mediator", "place"].forEach(k => { if (k in fields) m[k] = str(fields[k]).slice(0, 200); });
    ["best", "likely", "worst", "costsToTrial", "walkAway"].forEach(k => { if (k in fields) m.prep[k] = Math.max(0, cents(fields[k])); });
    if ("chance" in fields) m.prep.chance = Math.min(100, Math.max(0, Math.round(Number(String(fields.chance).replace("%", "")) || 0)));
    if ("kind" in fields) m.kind = KINDS[fields.kind] ? fields.kind : "mediation";
    ["statementDue", "decider"].forEach(k => { if (k in fields) m[k] = str(fields[k]).slice(0, 200); });
    if ("orderNotes" in fields) m.orderNotes = str(fields.orderNotes).slice(0, 4000);
    if ("authority" in fields) m.authority = fields.authority === true || fields.authority === "true" || fields.authority === "on";
    if ("notes" in fields) m.prep.notes = str(fields.notes).slice(0, 4000);
    return m;
  }

  /** Costs spent so far, from Time and costs (cents) */
  function spent(caseData) {
    try { return timeCosts().totals(caseData).costs; } catch { return 0; }
  }

  /**
   * The prep numbers: what going to trial is worth on your own estimates (chance × likely award − costs still to
   * spend), the latest offers and the gap to your walk-away number. All in cents.
   */
  function numbers(caseData) {
    const p = state(caseData).prep;
    const chance = Number(p.chance) || 0;
    const trialValue = Math.round((chance / 100) * (p.likely || 0)) - (p.costsToTrial || 0);
    const st = settlement().standing(caseData);
    const theirs = st.theirs ? st.theirs.amount : null;
    return {
      chance, trialValue, spent: spent(caseData),
      ours: st.ours ? st.ours.amount : null, theirs, gap: st.gap,
      walkAway: p.walkAway || 0,
      theirsVsWalkAway: theirs != null && p.walkAway ? theirs - p.walkAway : null,
      walkAwayVsTrial: p.walkAway ? p.walkAway - trialValue : null
    };
  }

  /** The other side's likely arguments: elements of each claim with no proof yet or disputed (from the proof chart) */
  function theirArguments(caseData) {
    try {
      return settlement().liability(caseData).flatMap(c => c.weaknesses.map(w => ({ claim: c.title || c.label, text: w.text, status: w.status, against: w.against })));
    } catch { return []; }
  }

  function logSession(caseData, { date = "", result = "", next = "", notes = "" } = {}) {
    if (!RESULTS[result]) return { error: "Choose how the session ended." };
    const m = state(caseData);
    const n = m.sessions.reduce((x, s) => Math.max(x, Number(str(s.id).replace(/\D/g, "")) || 0), 0) + 1;
    const session = { id: `MS${n}`, date: str(date), result, next: str(next), notes: str(notes).slice(0, 2000) };
    m.sessions.push(session);
    return { session };
  }

  function removeSession(caseData, id) {
    const m = state(caseData);
    const before = m.sessions.length;
    m.sessions = m.sessions.filter(s => s.id !== id);
    return m.sessions.length < before;
  }

  /**
   * What to have done before the meeting (#754): the statement by its due date, your numbers, someone there with
   * full authority to settle (courts usually order this for a settlement conference), the order read, what to bring.
   * Each item: { id, text, done, due?, late?, hint? }.
   */
  function checklist(caseData, today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)) {
    const m = state(caseData), conf = m.kind === "conference";
    const drafted = (caseData.drafts || []).some(d => d && d.type === "mediation-statement");
    const due = /^\d{4}-\d{2}-\d{2}$/.test(m.statementDue || "") ? m.statementDue : "";
    const items = [
      { id: "date", text: `${conf ? "Conference" : "Mediation"} date set`, done: !!m.date },
      { id: "statement", text: conf ? "Settlement statement written in the format the order asks for" : "Mediation statement written", done: drafted,
        due, late: !!(due && !drafted && due < today), hint: due ? "" : "Add the date it's due if the order or mediator gave one." },
      { id: "numbers", text: "Your private numbers filled in (likely award, chance, costs to trial, walk-away)", done: !!(m.prep.likely && m.prep.walkAway) },
      { id: "authority", text: conf ? "Someone with full authority to settle will attend in person (or as the order allows)" : "Whoever decides on your side will be there or reachable",
        done: !!m.authority, hint: m.decider ? `Decides: ${m.decider}` : "" },
      { id: "order", text: conf ? "Order read: deadline, format, page limit, whether the statement goes to the other side, who must attend" : "Mediator's instructions read",
        done: !!str(m.orderNotes) }
    ];
    return { items, done: items.filter(i => i.done).length, total: items.length, late: items.filter(i => i.late), bring: BRING };
  }

  /** The prep sheet as plain text, for printing (never filed) */
  function prepText(caseData) {
    const m = state(caseData), p = m.prep, n = numbers(caseData), $ = damages().money;
    const args = theirArguments(caseData);
    return [
      `PRIVATE ${m.kind === "conference" ? "SETTLEMENT CONFERENCE" : "MEDIATION"} PREP (not for the other side or the court)`,
      [m.date && `Date: ${m.date}`, m.mediator && `Mediator: ${m.mediator}`, m.place && `Place: ${m.place}`].filter(Boolean).join(" · "),
      "",
      `Best outcome at trial: ${$(p.best || 0)}`, `Likely award if I win: ${$(p.likely || 0)}`, `Worst outcome: ${$(p.worst || 0)}`,
      `My estimate of winning: ${n.chance}%`, `Costs still to spend to get through trial: ${$(p.costsToTrial || 0)} (spent so far: ${$(n.spent)})`,
      `Trial worth on my estimates: ${$(n.trialValue)}`, `Walk-away number: ${$(n.walkAway)}`,
      n.theirs != null ? `Their last offer: ${$(n.theirs)}` : "No offer from them yet.",
      n.ours != null ? `My last offer: ${$(n.ours)}` : "",
      "",
      "What they'll likely argue:", ...(args.length ? args.map(a => `- ${a.claim}: ${a.text} (${a.status === "none" ? "no proof yet" : "disputed"})`) : ["- (Fill in the proof chart to see weak spots.)"]),
      "", `Questions for the ${m.kind === "conference" ? "judge or mediator" : "mediator"}:`, ...QUESTIONS.map(q => `- ${q}`),
      "", "Before you go:", ...checklist(caseData).items.map(i => `[${i.done ? "x" : " "}] ${i.text}${i.due ? ` (due ${i.due})` : ""}`),
      "", "Bring:", ...BRING.map(b => `- ${b}`),
      m.orderNotes ? `\nWhat the order says: ${m.orderNotes}` : "",
      p.notes ? `\nNotes: ${p.notes}` : "", "", NOTE
    ].join("\n").replace(/\n{3,}/g, "\n\n");
  }

  return { KINDS, BRING, RESULTS, QUESTIONS, NOTE, checklist, state, setPrep, spent, numbers, theirArguments, logSession, removeSession, prepText };
});
