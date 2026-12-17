const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/nursing-home");

test("incidents in date order, update and remove", () => {
  const c = {};
  N.addIncident(c, { date: "2026-12-05", kind: "pressure", note: "Stage 2 on the heel", photos: true });
  const f = N.addIncident(c, { date: "2026-12-01", kind: "fall" }).incident;
  assert.deepStrictEqual(N.read(c).incidents.map(i => i.kind), ["fall", "pressure"]);
  assert.ok(N.addIncident(c, { date: "2026-12-01", kind: "slip" }).error);
  N.updateIncident(c, f.id, { toldWho: "Charge nurse" });
  assert.strictEqual(N.read(c).incidents[0].toldWho, "Charge nurse");
  assert.ok(N.removeIncident(c, f.id).ok);
});

test("dates: records in 2 working days or 30 days, appeal and stay dates", () => {
  const c = {};
  N.set(c, { recordsAskedOn: "2026-12-18", dischargeNoticeOn: "2026-12-10", dischargeOn: "2026-12-24", appealDays: 10 });
  assert.deepStrictEqual(N.dates(c), { recordsBy: "2026-12-22", noticeDays: 14, appealBy: "2026-12-20", stayAppealBy: "2026-12-23" });
  assert.deepStrictEqual(N.deadlineEntries(c, { today: "2026-12-17" }).map(e => e.id), ["nh-records", "nh-appeal", "nh-stay"]);
  N.set(c, { kind: "assisted", appealedOn: "2026-12-15" });
  assert.strictEqual(N.dates(c).recordsBy, "2027-01-17");
  assert.deepStrictEqual(N.deadlineEntries(c, { today: "2026-12-17" }).map(e => e.id), ["nh-records"]);
});

test("warnings: reports, short notice, appeal days, records overdue", () => {
  const c = {};
  N.set(c, { dischargeNoticeOn: "2026-12-10", dischargeOn: "2026-12-20", recordsAskedOn: "2026-12-01" });
  N.addIncident(c, { date: "2026-12-01", kind: "abuse" });
  N.addIncident(c, { date: "2026-12-02", kind: "belongings", note: "Wedding ring" });
  const w = N.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /911[\s\S]*Adult Protective Services/);
  assert.match(w, /police report/);
  assert.match(w, /ombudsman/);
  assert.match(w, /gave 10 days[\s\S]*483\.15\(c\)\(4\)/);
  assert.match(w, /Enter the number of days to appeal/);
  assert.match(w, /records were due/);
});

test("drafts", () => {
  const c = {};
  N.set(c, { resident: "Ruth Doe", room: "214", facility: "Maple Care", administrator: "A. Smith", dischargeNoticeOn: "2026-12-10", dischargeOn: "2027-01-09", dischargeReason: "Non-payment" });
  N.addIncident(c, { date: "2026-12-01", kind: "fall", injury: "Bruised hip", toldWho: "Nurse Kim" });
  assert.match(N.recordsRequestHtml(c, { name: "Pat Doe" }), /Ruth Doe, room 214[\s\S]*2 working days[\s\S]*Pat Doe/);
  assert.match(N.incidentComplaintHtml(c), /A\. Smith[\s\S]*Fall[\s\S]*Bruised hip[\s\S]*care plan meeting/);
  assert.match(N.surveyComplaintHtml(c), /Maple Care[\s\S]*Non-payment/);
  assert.match(N.dischargeAppealHtml(c), /January 9, 2027[\s\S]*483\.15\(c\)\(1\)\(ii\)/);
});
