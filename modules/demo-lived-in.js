// Shared logic: the lived-in demo case (the Pied Piper). A demo case can carry a `demoExtras` list of the everyday
// records a real case collects: people, damages, notes, a journal, payments, letters, service, offers, time and
// costs, and a hearing ahead. furnish() adds each one through its own feature's module, the way a person would
// with that feature's button, so the demo always has the shape the app keeps today; then it drops the list.
// No DOM code: used by the workspace (load-sample-matter.js), the server's demo and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(name => require(`./${name}`));
  else root.DemoLivedIn = factory(null, root);
})(typeof self !== "undefined" ? self : this, function (load, root) {
  const FILES = { People: "people", Damages: "damages", Testify: "testify", IncidentJournal: "incident-journal", Payments: "payments",
    Correspondence: "correspondence", ServiceLog: "service-log", Settlement: "settlement", TimeCosts: "time-costs", CaseBoard: "case-board" };
  const mod = name => (load ? load(FILES[name]) : root[name]);
  const DAY = 86400000;

  /** The day `days` after `now`, moved off a weekend, as YYYY-MM-DD */
  function dayAhead(now, days) {
    const d = new Date(Math.floor(now / DAY) * DAY + days * DAY);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }

  /** Adds a demo case's everyday records to it (in place) and removes the list. Returns what was added, by kind. */
  function furnish(caseData, { now = Date.now() } = {}) {
    const extras = caseData && caseData.demoExtras;
    const added = {};
    if (!extras) return added;
    delete caseData.demoExtras;
    const count = (kind, ok) => { if (ok) added[kind] = (added[kind] || 0) + 1; };
    (extras.people || []).forEach(p => count("people", mod("People").add(caseData, p).added));
    (extras.damages || []).forEach(d => count("damages", !mod("Damages").addLine(caseData, d).error));
    if (extras.interest) Object.assign(mod("Damages").state(caseData).interest, { rate: Number(extras.interest.rate) || 0, from: String(extras.interest.from || "") });
    (extras.notes || []).forEach(n => count("notes", !mod("Testify").add(caseData, n, { now: new Date(now) }).error));
    (extras.journal || []).forEach(j => count("journal", !mod("IncidentJournal").add(caseData, j, { now: new Date(j.at ? `${j.at}:00Z` : now) }).error));
    count("payments", mod("Payments").add(caseData, extras.payments || []).length);
    if (added.payments) added.payments = mod("Payments").state(caseData).lines.length;
    (extras.letters || []).forEach(l => count("letters", !!mod("Correspondence").add(caseData, l)));
    (extras.service || []).forEach(s => count("service", !mod("ServiceLog").add(caseData, s).error));
    (extras.offers || []).forEach(o => count("offers", !!mod("Settlement").addOffer(caseData, o)));
    (extras.timeCosts || []).forEach(t => count("timeCosts", !mod("TimeCosts").add(caseData, t).error));
    if (extras.board) {
      const Board = mod("CaseBoard");
      const countIds = (caseData.counts || []).map(c => c.id);
      (extras.board.elements || []).forEach(e => count("boardElements", !!Board.addElement(caseData, countIds[e.count - 1], e.text)));
      (extras.board.links || []).forEach(({ suggested, ...link }) => count("boardLinks", Board.linkRefs(caseData, link, { confirmed: !suggested }).status === "added"));
      (extras.board.notes || []).forEach(text => count("boardNotes", !!Board.addNote(caseData, text)));
      // Laid out by claim, as the board's Arrange button does
      Board.applyLayout(caseData, Board.autoLayout(caseData, "claims").layout);
      // …and again the first time it is opened, when the cards' real sizes are known
      Board.boardOf(caseData).arrangeOnOpen = "claims";
    }
    if (extras.hearing) {
      const { inDays, ...event } = extras.hearing;
      if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
      caseData.clerkCalendarEvents.push({ type: "Hearing", ...event, date: dayAhead(now, Number(inDays) || 21) });
      added.hearing = 1;
    }
    return added;
  }

  return { furnish, dayAhead };
});
