// Time limits to file (#449): the period listed for each kind of claim, the last day, warnings and the calendar
const test = require("node:test");
const assert = require("node:assert/strict");
const Limitations = require("../modules/limitations");
const DeadlineRules = require("../modules/deadline-rules");
const CalendarExport = require("../modules/calendar-export");
const AppNotify = require("../modules/app-notify");

const NOW = Date.parse("2026-12-16T12:00:00");
const caseOf = (counts, jurisdiction = "GA") => ({ caseInfo: { jurisdiction }, counts });

test("the kind of claim is guessed from the count's name, and every listed period is marked to be checked", () => {
  assert.equal(Limitations.guessType({ title: "Negligence" }), "personal-injury");
  assert.equal(Limitations.guessType({ title: "Breach of Contract" }), "written-contract");
  assert.equal(Limitations.guessType({ title: "Unjust Enrichment" }), "oral-contract");
  assert.equal(Limitations.guessType({ title: "Defamation" }), "defamation");
  assert.equal(Limitations.guessType({ title: "Something else" }), "");
  for (const [j, row] of Object.entries(Limitations.LIMITS)) for (const [type, p] of Object.entries(row)) {
    assert.ok(Limitations.TYPES.some(t => t.id === type), `${j} ${type}`);
    assert.equal(p.checked, false, `${j} ${type} must be checked against the statute before it's marked checked`);
    assert.ok(p.years > 0 && p.cite, `${j} ${type}`);
  }
});

test("the last day is the same date years later, and Feb 29 falls back to Feb 28", () => {
  assert.equal(Limitations.addYears("2024-02-29", 2), "2026-02-28");
  assert.equal(Limitations.addYears("2025-03-04", 4), "2029-03-04");
  assert.equal(Limitations.addYears("2025-03-04", 0.5), "2025-09-04");
});

test("a count with a date gets its last day, time left and a warning level", () => {
  const c = caseOf([{ id: "c1", title: "Negligence", limitations: { arose: "2025-01-20" } }]);
  const r = Limitations.forCount(c, c.counts[0], { now: NOW });
  assert.equal(r.type, "personal-injury");
  assert.equal(r.guessed, true);
  assert.equal(r.years, 2);
  assert.equal(r.cite, "O.C.G.A. § 9-3-33");
  assert.equal(r.lastDay, "2027-01-20");
  assert.equal(r.daysLeft, 35);
  assert.equal(r.level, "90");
  assert.ok(r.flags.some(f => /discovered/.test(f)));
  const soon = Limitations.forCount(c, { title: "x", limitations: { type: "defamation", arose: "2025-12-20" } }, { now: NOW });
  assert.equal(soon.level, "7");
  assert.equal(Limitations.forCount(c, { title: "x", limitations: { type: "defamation", arose: "2025-01-01" } }, { now: NOW }).level, "passed");
});

test("a typed period wins, and what's missing is said", () => {
  const c = caseOf([{ title: "Odd claim" }], "US");
  const r = Limitations.forCount(c, c.counts[0], { now: NOW });
  assert.deepEqual(r.missing, ["the kind of claim", "the period", "the date the claim arose"]);
  const typed = Limitations.forCount(c, { title: "Negligence", limitations: { years: 3, arose: "2025-06-01" } }, { now: NOW });
  assert.equal(typed.years, 3);
  assert.equal(typed.typedYears, true);
  assert.equal(typed.lastDay, "2028-06-01");
  const none = Limitations.forCount(c, { title: "Negligence", limitations: { arose: "2025-06-01" } }, { now: NOW });
  assert.match(none.missing[0], /none on file for this kind of claim in/);
});

test("the last day shows on the deadlines list and the calendar, and reminders start 90 days out", () => {
  const c = caseOf([{ id: "c1", title: "Negligence", limitations: { arose: "2025-03-01" } }, { id: "c2", title: "Breach of contract", filed: true, limitations: { arose: "2025-03-01" } }]);
  const d = DeadlineRules.list(c, { now: new Date(NOW) }).filter(x => x.type === "limitations");
  assert.equal(d.length, 2);
  assert.equal(d.find(x => x.id === "limitations-c1").due, "2027-03-01");
  assert.equal(d.find(x => x.id === "limitations-c2").done, true);
  const ev = CalendarExport.events(c, { now: new Date(NOW) }).filter(e => e.uid.startsWith("limitations-"));
  assert.deepEqual(ev.map(e => e.uid), ["limitations-c1"], "a filed count has nothing left to file");
  assert.match(CalendarExport.buildIcs(c, { now: new Date(NOW) }).ics, /Last day to file \(time limit listed\): Negligence/);
  const due = AppNotify.due(c, { now: new Date("2027-01-15T09:00:00") });
  assert.equal(due.length, 1);
  assert.match(due[0].key, /limitations-c1:90$/);
  assert.equal(AppNotify.due(c, { now: new Date("2026-10-01T09:00:00") }).length, 0);
});
