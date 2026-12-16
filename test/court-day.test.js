const test = require("node:test");
const assert = require("node:assert");
const CourtDay = require("../modules/court-day");
const HearingPrep = require("../modules/hearing-prep");

test("arrival time is 30 minutes early in the same style", () => {
  assert.strictEqual(CourtDay.arriveBy("09:00"), "08:30");
  assert.strictEqual(CourtDay.arriveBy("1:15 PM"), "12:45 PM");
  assert.strictEqual(CourtDay.arriveBy("12:10 pm"), "11:40 AM");
  assert.strictEqual(CourtDay.arriveBy("morning"), "");
});

test("a motion hearing's kit: place, arrival, its papers and prep-card exhibits", () => {
  const caseData = {
    clerkCalendarEvents: [{ type: "Hearing", date: "2026-05-04", time: "09:30", title: "Hearing: Motion to Compel", location: "Fulton County Courthouse, Room 4D" }],
    drafts: [{ title: "Motion to Compel Discovery" }, { title: "Proposed Order on Motion to Compel" }, { title: "Motion for Summary Judgment" }, { title: "Response to Motion to Compel" }]
  };
  const hearing = HearingPrep.hearings(caseData)[0];
  HearingPrep.save(caseData, hearing, { argument: "", questions: [], exhibits: [{ ref: "#[Exhibit 3]", why: "" }], reminders: [] });
  const k = CourtDay.kit(caseData, hearing, { today: "2026-05-03" });
  assert.strictEqual(k.kind, "motion");
  assert.strictEqual(k.daysLeft, 1);
  assert.strictEqual(k.where.arrive, "09:00");
  assert.match(k.where.mapUrl, /Room%204D/);
  const bring = k.bring.join("\n");
  assert.match(bring, /Motion to Compel Discovery; Response to Motion to Compel/);
  assert.doesNotMatch(bring, /Summary Judgment|Proposed Order/);
  assert.match(bring, /Exhibit 3/);
  assert.match(bring, /prep cards/);
  const html = CourtDay.html(k, { caseTitle: "Doe v. Roe" });
  assert.match(html, /tomorrow/);
  assert.match(html, /not legal advice/);
  assert.strictEqual(CourtDay.next(caseData, { today: "2026-05-01" }).key, hearing.key);
});

test("a remote trial: video link, no map or security, trial steps", () => {
  const caseData = { clerkCalendarEvents: [{ type: "Trial", date: "2026-06-01", title: "Bench trial", location: "Zoom https://zoom.us/j/123" }] };
  const k = CourtDay.kit(caseData, HearingPrep.hearings(caseData)[0], { today: "2026-05-30" });
  assert.strictEqual(k.kind, "trial");
  assert.strictEqual(k.where.link, "https://zoom.us/j/123");
  assert.strictEqual(k.where.mapUrl, "");
  assert.strictEqual(k.where.security, "");
  assert.ok(k.happens.some(t => /Opening statements/.test(t)));
  assert.ok(k.check.some(t => /video link/.test(t)));
});

test("a notification the evening before, once", () => {
  const AppNotify = require("../modules/app-notify");
  const caseData = { clerkCalendarEvents: [{ type: "Hearing", date: "2026-05-04", time: "09:30", title: "Hearing: Motion to Compel" }] };
  const morning = AppNotify.due(caseData, { now: new Date(2026, 4, 3, 9) }).filter(n => n.key.startsWith("courtday:"));
  assert.strictEqual(morning.length, 0);
  const evening = AppNotify.due(caseData, { now: new Date(2026, 4, 3, 18) }).filter(n => n.key.startsWith("courtday:"));
  assert.strictEqual(evening.length, 1);
  assert.strictEqual(evening[0].title, "Court tomorrow");
  assert.strictEqual(AppNotify.due(caseData, { now: new Date(2026, 4, 3, 19), sent: [evening[0].key] }).filter(n => n.key.startsWith("courtday:")).length, 0);
});
