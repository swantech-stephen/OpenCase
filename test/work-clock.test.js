// Work hours clock (#1175): punches add up to shifts, days and weeks; the phone shows the same totals.
const test = require("node:test");
const assert = require("node:assert");
const CA = require("../modules/companion-apps");
const WorkClock = require("../modules/work-clock");
const WageClaim = require("../modules/wage-claim");

test("punches add up to shifts, breaks, days and weeks over the threshold", () => {
  const c = {};
  for (const [at, punch] of [["2026-03-02T08:00", "in"], ["2026-03-02T12:00", "break"], ["2026-03-02T12:30", "back"], ["2026-03-02T17:00", "out"]]) WorkClock.addPunch(c, { at, punch, source: "phone" });
  assert.ok(WorkClock.addPunch(c, { at: "2026-03-02 17:00", punch: "out" }).duplicate, "the same punch sent twice is kept once");
  for (const d of ["03", "04", "05", "06"]) assert.ok(!WorkClock.addShift(c, { day: `2026-03-${d}`, start: "07:00", end: "19:00", breakMinutes: 30 }).error);
  WorkClock.addShift(c, { day: "2026-03-07", start: "22:00", end: "06:00" });   // overnight: counted on the day it started
  const l = WorkClock.log(c);
  assert.strictEqual(l.days.length, 6);
  assert.strictEqual(l.days[0].hours, 8.5);
  assert.strictEqual(l.days[1].hours, 11.5);
  assert.strictEqual(l.days[5].hours, 8);
  assert.strictEqual(l.weeks.length, 1);
  assert.strictEqual(l.weeks[0].weekOf, "2026-03-01");
  assert.strictEqual(l.weeks[0].hours, 62.5);
  assert.strictEqual(l.weeks[0].over, 22.5);
  assert.deepStrictEqual(WorkClock.set(c, { threshold: "70", weekStart: "Monday" }).settings, { threshold: 70, weekStart: 1, employer: "" });
  assert.strictEqual(WorkClock.log(c).overWeeks.length, 0);
  assert.strictEqual(WorkClock.log(c).weeks[0].weekOf, "2026-03-02");
  assert.ok(WorkClock.addPunch(c, { at: "tomorrow", punch: "in" }).error);
  assert.ok(WorkClock.set(c, { threshold: "0" }).error);
});

test("gaps are listed, an open shift is counted up to now on the phone", () => {
  const p = [{ at: "2026-03-02T08:00", punch: "in" }, { at: "2026-03-03T08:00", punch: "in" }, { at: "2026-03-03T09:00", punch: "back" }, { at: "2026-03-03T12:00", punch: "break" }];
  const { problems } = CA.CLOCK.shifts(p);
  assert.ok(problems.some(x => /no clock-out/.test(x.text)));
  assert.ok(problems.some(x => /Back from break .* no break before it/.test(x.text)));
  assert.strictEqual(CA.CLOCK.status(p), "break");
  const s = CA.CLOCK.summary([{ at: "2026-03-05T08:00", punch: "in" }], { now: "2026-03-05T10:15" });
  assert.deepStrictEqual(s, { today: 2.25, week: 2.25, status: "in" });
  assert.strictEqual(CA.punchLine({ meta: { at: "2026-03-05T08:00", punch: "in", job: "Barn" } }), "Clock in 2026-03-05 at 08:00 (Barn)");
  assert.ok(CA.find("clock") && CA.scripts().includes("companion-clock.js"));
  assert.deepStrictEqual(CA.cleanItem("clock", { kind: "punch", title: "Clock in", meta: { at: "2026-03-05T08:00", punch: "in", other: "x" } }).item.meta, { at: "2026-03-05T08:00", punch: "in" });
});

test("weekly hours go to the unpaid wages tool, keeping what was paid; the time sheet shows the punches", () => {
  const c = { wageClaim: { weeks: [{ id: "W1", weekOf: "2026-03-01", hours: 40, paid: 60000 }] } };
  WorkClock.addShift(c, { day: "2026-03-02", start: "08:00", end: "20:00" });
  WorkClock.addPunch(c, { at: "2026-03-09T08:00", punch: "in", source: "phone", photos: ["u1"] });
  WorkClock.addPunch(c, { at: "2026-03-09T18:00", punch: "out", source: "phone" });
  const r = WorkClock.toWageClaim(c, WageClaim);
  assert.deepStrictEqual(r.weeks.map(w => [w.weekOf, w.hours, w.replaced]), [["2026-03-01", 12, true], ["2026-03-08", 10, false]]);
  assert.strictEqual(c.wageClaim.weeks.find(w => w.weekOf === "2026-03-01").paid, 60000);
  const html = WorkClock.sheetHtml(c, { name: "Pat Doe", exhibitName: u => (u === "u1" ? "Exhibit 4" : "") });
  assert.match(html, /TIME SHEET/);
  assert.match(html, /Clock in 8:00 am ⏱ \[Exhibit 4\]/);
  assert.match(html, /22 hours in all/);
  assert.match(html, /made on a phone at the time/);
});
