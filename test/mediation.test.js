const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/mediation");
const Settlement = require("../modules/settlement");
const TimeCosts = require("../modules/time-costs");

test("prep numbers: trial worth on own estimates, offers, walk-away gaps", () => {
  const c = { timeline: [] };
  M.setPrep(c, { date: "2026-12-20", mediator: "J. Smith", best: "$20,000", likely: "$10,000", worst: "0", chance: "60%", costsToTrial: "$1,500", walkAway: "$5,000" });
  Settlement.addOffer(c, { date: "2026-11-01", from: "them", amount: "$3,000" });
  Settlement.addOffer(c, { date: "2026-11-05", from: "us", amount: "$9,000" });
  TimeCosts.add(c, { kind: "cost", amount: "$400", category: "Filing fees", description: "Filing" });
  const n = M.numbers(c);
  assert.equal(n.trialValue, 450000);
  assert.equal(n.theirs, 300000);
  assert.equal(n.gap, 600000);
  assert.equal(n.theirsVsWalkAway, -200000);
  assert.equal(n.walkAwayVsTrial, 50000);
  assert.equal(n.spent, 40000);
  assert.equal(M.setPrep(c, { chance: 140 }).prep.chance, 100);
  const text = M.prepText(c);
  assert.match(text, /PRIVATE MEDIATION PREP/);
  assert.match(text, /Mediator: J\. Smith/);
  assert.match(text, /Walk-away number: \$5,000\.00/);
  assert.match(text, /not a prediction or legal advice/);
});

test("sessions: log needs a result; remove", () => {
  const c = {};
  assert.match(M.logSession(c, { date: "2026-12-20" }).error, /how the session ended/);
  const { session } = M.logSession(c, { date: "2026-12-20", result: "continued", next: "2027-01-10" });
  assert.equal(session.id, "MS1");
  assert.equal(M.logSession(c, { result: "settled" }).session.id, "MS2");
  assert.ok(M.removeSession(c, "MS1"));
  assert.equal(M.state(c).sessions.length, 1);
});

test("settlement conference checklist (#754): statement due, authority, order read", () => {
  const c = { drafts: [] };
  M.setPrep(c, { kind: "conference", date: "2027-02-10", statementDue: "2027-02-01", likely: "$10,000", walkAway: "$4,000" });
  let k = M.checklist(c, "2027-02-03");
  assert.equal(k.total, 5);
  assert.equal(k.done, 2);
  assert.deepEqual(k.late.map(i => i.id), ["statement"]);
  assert.match(k.items.find(i => i.id === "authority").text, /full authority to settle/);
  M.setPrep(c, { authority: "on", decider: "Me", orderNotes: "5 pages, exchanged with the other side" });
  c.drafts.push({ type: "mediation-statement" });
  k = M.checklist(c, "2027-02-03");
  assert.equal(k.done, 5);
  assert.equal(k.late.length, 0);
  assert.equal(M.setPrep(c, { kind: "nonsense" }).kind, "mediation");
  M.setPrep(c, { kind: "conference" });
  const text = M.prepText(c);
  assert.match(text, /PRIVATE SETTLEMENT CONFERENCE PREP/);
  assert.match(text, /\[x\] Someone with full authority/);
  assert.match(text, /What the order says: 5 pages/);
});
