// Ending the case (#503): the ways to end it (voluntary dismissal, stipulation, court order), the dismissal draft's
// body, the settlement close-out checklist, and closing the case, which sets its open hearings and deadlines aside
// (kept, so reopening puts them back). Pure logic for the page, the agent tool and the tests.
//   caseData.caseClosing = { checked: { key: "YYYY-MM-DD" }, paymentDue, dismissalDue, outcome, closedOn, notes,
//                            setAside: [calendar entries removed on closing] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EndCase = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const RULES = {
    US: { cite: "Fed. R. Civ. P. 41(a)", source: "https://www.law.cornell.edu/rules/frcp/rule_41",
      notice: "A plaintiff can dismiss by filing a notice only before the other side serves an answer or a motion for summary judgment (Rule 41(a)(1)(A)(i)).",
      stipulation: "At any time, a stipulation of dismissal signed by every party who has appeared ends the case without an order (Rule 41(a)(1)(A)(ii)).",
      motion: "Otherwise it takes a court order, on terms the court considers proper (Rule 41(a)(2)).",
      twice: "If the plaintiff has already dismissed the same claim once before, a second notice dismissal counts as a decision on the merits.",
      prejudice: "Unless the paper says otherwise, a voluntary dismissal is without prejudice." },
    GA: { cite: "O.C.G.A. § 9-11-41", source: "https://law.justia.com/codes/georgia/title-9/chapter-11/article-6/section-9-11-41/",
      notice: "A plaintiff can dismiss by filing a written notice any time before the first witness is sworn at trial (§ 9-11-41(a)(1)(A)).",
      stipulation: "A stipulation of dismissal signed by every party who has appeared also ends the case without an order (§ 9-11-41(a)(1)(B)).",
      motion: "Otherwise it takes a court order, on terms the court considers proper (§ 9-11-41(a)(2)).",
      twice: "A second voluntary dismissal of the same claim counts as a decision on the merits (§ 9-11-41(a)(3)).",
      prejudice: "Unless the paper says otherwise, a voluntary dismissal is without prejudice. Georgia's renewal statute (O.C.G.A. § 9-2-61) can allow refiling within six months after a dismissal without prejudice." }
  };
  const rulesFor = id => RULES[id] || RULES.US;

  const KINDS = {
    notice: { title: "NOTICE OF VOLUNTARY DISMISSAL", label: "Notice of voluntary dismissal", plaintiffOnly: true },
    stipulation: { title: "STIPULATION OF DISMISSAL", label: "Stipulation of dismissal (both sides sign)" },
    motion: { title: "MOTION FOR VOLUNTARY DISMISSAL", label: "Motion asking the court to dismiss" }
  };

  /** The ways to end the case open to this side, in plain words with the rule */
  function options(ourSide, law = "US") {
    const r = rulesFor(law);
    const plaintiff = String(ourSide || "").toUpperCase() !== "DEFENDANT";
    return [
      { kind: "notice", label: KINDS.notice.label, available: plaintiff, text: r.notice, why: plaintiff ? "" : "Only the plaintiff can dismiss by notice." },
      { kind: "stipulation", label: KINDS.stipulation.label, available: true, text: r.stipulation },
      { kind: "motion", label: KINDS.motion.label, available: plaintiff, text: r.motion, why: plaintiff ? "" : "A defendant ends the case by stipulation, by a motion to dismiss or for summary judgment, or by judgment." }
    ];
  }

  const lines = v => (Array.isArray(v) ? v : String(v || "").split(/\n|;/)).map(s => String(s).trim()).filter(Boolean);

  /** The body of the dismissal paper, between the caption and the signature */
  function bodyHtml(opts = {}) {
    const kind = KINDS[opts.kind] ? opts.kind : "notice";
    const r = rulesFor(opts.law);
    const prejudice = opts.prejudice === "with" ? "with prejudice" : "without prejudice";
    const claims = lines(opts.claims);
    const parties = lines(opts.parties);
    const filer = opts.filer || "Plaintiff";
    const named = [...claims.map(c => `the claim ${esc(c)}`), ...parties.map(x => `all claims against ${esc(x)}`)];
    const what = named.length ? named.join("; ") : "this action in its entirety";
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    const fees = opts.fees === "own" ? " Each party shall bear its own costs and attorney's fees." : "";
    if (kind === "stipulation") return p(`The parties, who are all of the parties that have appeared in this action, stipulate under ${esc(r.cite)} to the dismissal of ${what}, ${prejudice}.${fees}`)
      + `<p style="margin-top: 24pt;">Agreed by:</p><p>____________________________<br>${esc(filer)}</p><p>____________________________<br>${esc(opts.other || "Defendant")}</p>`;
    if (kind === "motion") return p(`${esc(filer)} moves the Court under ${esc(r.cite)} for an order dismissing ${what}, ${prejudice}.${fees}`)
      + (opts.reason ? p(esc(opts.reason)) : "")
      + p(`${esc(filer)} asks that the Court grant this motion and enter an order of dismissal on the terms stated.`);
    return p(`${esc(filer)} gives notice under ${esc(r.cite)} that the plaintiff voluntarily dismisses ${what}, ${prejudice}.${fees}`);
  }

  const CHECKLIST = [
    { key: "agreement", label: "Settlement agreement signed by everyone" },
    { key: "payment", label: "Payment received and cleared", due: "paymentDue" },
    { key: "release", label: "Release delivered" },
    { key: "dismissal", label: "Dismissal filed with the court", due: "dismissalDue" },
    { key: "order", label: "Court entered the dismissal or the case shows closed on the docket" },
    { key: "copies", label: "Copies of the agreement, the dismissal and proof of payment saved to the case" }
  ];

  function state(caseData) {
    const c = caseData.caseClosing && typeof caseData.caseClosing === "object" ? caseData.caseClosing : {};
    if (!c.checked || typeof c.checked !== "object") c.checked = {};
    if (!Array.isArray(c.setAside)) c.setAside = [];
    caseData.caseClosing = c;
    return c;
  }

  /** The close-out checklist with what is done and when things are due */
  function checklist(caseData) {
    const c = state(caseData);
    const drafted = (caseData.drafts || []).some(d => d.type === "dismissal");
    return CHECKLIST.map(i => ({ ...i, done: c.checked[i.key] || "", due: i.due ? c[i.due] || "" : "", hint: i.key === "dismissal" && drafted && !c.checked.dismissal ? "A dismissal is drafted; file it, then tick this." : "" }));
  }

  /** Ticks or clears checklist items and sets the agreement's dates; keeps the calendar in step */
  function update(caseData, fields = {}, today = "") {
    const c = state(caseData);
    for (const [k, v] of Object.entries(fields.checked || {})) {
      if (!CHECKLIST.some(i => i.key === k)) continue;
      if (v) c.checked[k] = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : (c.checked[k] || today);
      else delete c.checked[k];
    }
    for (const k of ["paymentDue", "dismissalDue", "outcome", "notes"]) if (k in fields) c[k] = String(fields[k] || "").trim();
    syncCalendar(caseData);
    return c;
  }

  /** One calendar deadline for each agreement date not yet done */
  function syncCalendar(caseData) {
    const c = state(caseData);
    if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
    caseData.clerkCalendarEvents = caseData.clerkCalendarEvents.filter(e => !e.endCase);
    if (c.closedOn) return;
    const want = [["payment", "paymentDue", "Settlement payment due"], ["dismissal", "dismissalDue", "Dismissal due to be filed under the settlement"]];
    for (const [key, field, title] of want) {
      if (c[field] && !c.checked[key]) caseData.clerkCalendarEvents.push({ type: "Deadline", date: c[field], time: "", title, location: "", notes: "From the settlement close-out checklist.", endCase: key });
    }
  }

  const OUTCOMES = { settled: "Settled", dismissed: "Dismissed", judgment: "Judgment entered", other: "Other" };

  /** Closes the case: records the date and outcome and sets aside the hearings and deadlines on or after it */
  function close(caseData, { date, outcome = "settled", notes } = {}) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return { error: "Give the date the case ended (YYYY-MM-DD)." };
    const c = state(caseData);
    if (c.closedOn) return { error: `The case is already closed (${c.closedOn}).` };
    c.closedOn = date;
    c.outcome = OUTCOMES[outcome] ? outcome : "other";
    if (notes != null) c.notes = String(notes);
    const events = Array.isArray(caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : [];
    const ends = e => !e.endCase && String(e.date || "") >= date && /hearing|deadline|trial|conference/i.test(String(e.type || ""));
    c.setAside = events.filter(ends);
    caseData.clerkCalendarEvents = events.filter(e => !ends(e) && !e.endCase);
    return { ok: true, setAside: c.setAside.length };
  }

  /** Reopens a closed case and puts the set-aside entries back on the calendar */
  function reopen(caseData) {
    const c = state(caseData);
    if (!c.closedOn) return { error: "The case isn't closed." };
    caseData.clerkCalendarEvents = [...(caseData.clerkCalendarEvents || []), ...c.setAside];
    const back = c.setAside.length;
    c.setAside = [];
    delete c.closedOn;
    syncCalendar(caseData);
    return { ok: true, restored: back };
  }

  const isClosed = caseData => !!(caseData && caseData.caseClosing && caseData.caseClosing.closedOn);

  return { RULES, rulesFor, KINDS, options, bodyHtml, CHECKLIST, checklist, update, syncCalendar, OUTCOMES, close, reopen, isClosed, state };
});
