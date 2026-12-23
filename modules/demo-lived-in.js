// Shared logic: the lived-in demo case (the Pied Piper). A demo case can carry a `demoExtras` list of the everyday
// records a real case collects: people, damages, notes, a journal, payments, letters, service, offers, time and
// costs, and a hearing ahead. furnish() adds each one through its own feature's module, the way a person would
// with that feature's button, so the demo always has the shape the app keeps today; then it drops the list.
// No DOM code: used by the workspace (load-sample-matter.js), the server's demo and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(name => require(`./${name}`));
  else root.DemoLivedIn = factory(null, root);
})(typeof self !== "undefined" ? self : this, function (load, root) {
  const FILES = { People: "people", Damages: "damages", Testify: "testify", Payments: "payments",
    Correspondence: "correspondence", ServiceLog: "service-log", Settlement: "settlement", TimeCosts: "time-costs", CaseBoard: "case-board",
    Renewals: "renewals", Equipment: "equipment", FarmLogs: "farm-logs", InsurancePolicies: "insurance-policies", FarmLeases: "farm-leases", Sales: "sales", ChannelBoard: "channel-board" };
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
    // The sample's journal entries are Testify notes that say when, where and who (the journal is part of Testify)
    (extras.journal || []).forEach(j => count("journal", !mod("Testify").add(caseData, { ...j, files: j.exhibits }, { now: new Date(j.at ? `${j.at}:00Z` : now) }).error));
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
    // A records matter's lists (the farm demo). Dates still to come are counted from today.
    const ahead = days => new Date(Math.floor(now / DAY) * DAY + days * DAY).toISOString().slice(0, 10);
    (extras.renewals || []).forEach(({ inDays, ...r }) => count("renewals", !mod("Renewals").add(caseData, { ...r, due: ahead(Number(inDays) || 30) }).error));
    (extras.equipment || []).forEach(({ log = [], ...item }) => {
      const out = mod("Equipment").add(caseData, item);
      count("equipment", !out.error);
      if (out.item) log.forEach(entry => mod("Equipment").logEntry(caseData, out.item.id, entry));
    });
    (extras.fields || []).forEach(({ log = [], ...field }) => {
      const out = mod("FarmLogs").addField(caseData, field);
      count("fields", !out.error);
      if (out.field) log.forEach(entry => mod("FarmLogs").logField(caseData, { ...entry, fieldId: out.field.id }));
    });
    (extras.animals || []).forEach(a => count("animals", !mod("FarmLogs").addAnimal(caseData, a).error));
    if (extras.policy) {
      const { renewsInDays, ...policy } = extras.policy;
      count("policies", !mod("InsurancePolicies").add(caseData, { ...policy, renewsOn: ahead(Number(renewsInDays) || 45) }).error);
    }
    if (extras.lease) {
      const { rentPaidOn, ...lease } = extras.lease;
      // The lease year starts on the day the rent was paid (the date on the lease)
      const out = mod("FarmLeases").addLease(caseData, { ...lease, ...(rentPaidOn ? { yearStart: String(rentPaidOn).slice(5) } : {}) });
      count("leases", !out.error);
      if (out.lease && rentPaidOn) mod("FarmLeases").addRent(caseData, out.lease.id, { dueOn: rentPaidOn, paidOn: rentPaidOn, paid: String((Number(lease.rent) || 0) * (Number(lease.acres) || 1)) });
    }
    (extras.sales || []).forEach(sale => count("sales", !mod("Sales").add(caseData, sale).error));
    if (extras.stand) {
      const Board = mod("ChannelBoard"), board = Board.state(caseData);
      board.name = extras.stand.name || board.name; board.tagline = extras.stand.tagline || board.tagline;
      (extras.stand.prices || []).forEach(p => count("standPrices", !Board.addPrice(caseData, p).error));
      (extras.stand.hours || []).forEach(([day, open, close]) => Board.setHours(caseData, day, open, close));
      (extras.stand.posts || []).forEach(p => count("standPosts", !Board.addPost(caseData, p).error));
      // The board was set up before the demo opened: its history isn't of changes made today
      board.log = [];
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
