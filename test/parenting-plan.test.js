const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/parenting-plan");

test("every pattern's cycle is A and B, and week on / week off splits evenly", () => {
  Object.entries(P.PATTERNS).forEach(([k, p]) => { if (k !== "custom") assert.match(p.cycle, /^[AB]{14}$/, k); });
  const c = {};
  assert.ok(P.set(c, { pattern: "week-on-week-off", startsOn: "2027-01-04", first: "them" }).plan);
  const cal = P.calendar(c, "2027-01-04", 14);
  assert.deepEqual(cal.map(d => d.who).join(","), Array(7).fill("them").concat(Array(7).fill("us")).join(","));
  const o = P.overnights(c);
  assert.equal(o.days, 365);
  assert.ok(Math.abs(o.us - o.them) <= 7);
});

test("every other weekend gives the weekend parent about 2 nights in 14, and holidays override by year", () => {
  const c = {};
  P.set(c, { pattern: "alternate-weekends", startsOn: "2027-01-01", first: "us" });
  const o = P.overnights(c);
  assert.ok(o.usPct > 13 && o.usPct < 16, String(o.usPct));
  assert.ok(P.addHoliday(c, { name: "Thanksgiving", on: "11-25", nights: 2, rule: "even", to: "us" }).holiday);
  const day = (from) => P.calendar(c, from, 1)[0];
  assert.equal(day("2027-11-25").who, "them", "odd year goes to the other parent");
  assert.equal(day("2027-11-25").holiday, "Thanksgiving");
  assert.equal(P.calendar(c, "2028-11-26", 1)[0].who, "us");
  assert.equal(P.calendar(c, "2028-11-27", 1)[0].holiday, undefined);
});

test("custom schedules, validation and the start day warning", () => {
  const c = {};
  assert.match(P.set(c, { pattern: "every-day" }).error, /Unknown schedule/);
  assert.match(P.set(c, { custom: "AXB" }).error, /A and B/);
  assert.match(P.set(c, { decisions: { school: "joint" } }).error, /Unknown decision/);
  P.set(c, { pattern: "custom", custom: "aab b", startsOn: "2027-01-05" });
  assert.equal(P.calendar(c, "2027-01-05", 4).map(d => d.who).join(""), "ususthemthem");
  P.set(c, { pattern: "2-2-3", startsOn: "2027-01-05" });
  assert.ok(P.warnings(c, { now: new Date("2027-01-10") }).some(w => /meant to start on a Monday; the start date is a Tuesday/.test(w)));
});

test("children by initials, ages, and the log summary", () => {
  const c = {};
  assert.match(P.addChild(c, {}).error, /initials/);
  P.addChild(c, { name: "Jamie Doe", born: "2009-06-01" });
  const w = P.warnings(c, { now: new Date("2027-07-01T12:00:00Z") });
  assert.ok(w.some(x => /"J.D." for Jamie Doe/.test(x)));
  assert.ok(w.some(x => /is 18/.test(x)));
  assert.equal(P.ageOn("2009-06-01", "2027-05-31"), 17);
  ["2027-02-01", "2027-02-08", "2027-02-15"].forEach(on => P.logExchange(c, { on, who: "them", outcome: "missed" }));
  P.logExchange(c, { on: "2027-01-25", who: "them", outcome: "late", minutesLate: 45 });
  assert.match(P.logExchange(c, { on: "x" }).error, /YYYY/);
  const s = P.logSummary(c);
  assert.deepEqual([s.them.total, s.them.missed, s.them.late, s.them.minutesLate], [4, 3, 1, 45]);
  assert.equal(P.read(c).log[0].on, "2027-01-25", "kept in date order");
  assert.ok(P.warnings(c).some(x => /3 missed/.test(x)));
});

test("the plan and the log drafts", () => {
  const c = {};
  P.addChild(c, { name: "J.D.", born: "2018-03-02" });
  P.set(c, { pattern: "2-2-5-5", startsOn: "2027-01-04", first: "us", exchangeTime: "6 p.m.", exchangePlace: "the school", decisions: { education: "joint", health: "us" } });
  P.addHoliday(c, { name: "Winter break", on: "12-24", nights: 4, rule: "odd", to: "them" });
  const html = P.planHtml(c, { us: "Alex Roe", them: "Sam Doe" });
  assert.match(html, /2-2-5-5 schedule beginning January 4, 2027, with Alex Roe having the first turn/);
  assert.match(html, /Sam Doe in odd years, Alex Roe in even years/);
  assert.match(html, /Education: decided together/);
  assert.match(html, /Health care: decided by Alex Roe/);
  assert.match(html, /overnights/);
  P.logExchange(c, { on: "2027-02-01", who: "them", outcome: "missed", note: "No call <b>" });
  const log = P.logHtml(c, { us: "Alex Roe", them: "Sam Doe" });
  assert.match(log, /Sam Doe's time: 1 logged, 1 missed/);
  assert.match(log, /No call &lt;b&gt;/);
});
