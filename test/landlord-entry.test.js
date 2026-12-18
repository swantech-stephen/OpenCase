// Landlord entry and privacy (#1011)
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../modules/landlord-entry");

const base = () => { const c = {}; L.set(c, { landlord: "Acme", address: "4 Oak", complainedOn: "2026-10-01" }); return c; };

test("set and addEntry validate", () => {
  const c = base();
  assert.match(L.set(c, { noticeHours: "x" }).error, /hours/);
  assert.match(L.addEntry(c, {}).error, /date/);
  assert.match(L.addEntry(c, { date: "2026-10-10", time: "9pm" }).error, /HH:MM/);
  assert.match(L.addEntry(c, { date: "2026-10-10", noticeAt: "2026-10-09" }).error, /YYYY-MM-DDTHH:MM/);
  assert.match(L.addEntry(c, { date: "2026-10-10", reason: "party" }).error, /reason/);
  const x = L.addEntry(c, { date: "2026-10-10", noticeAt: "2026-10-09T10:00" }).item;
  assert.equal(x.noticeHow, "written");
  assert.match(L.updateEntry(c, "E9", {}).error, /No entry/);
  assert.equal(L.removeEntry(c, "E1").ok, true);
});

test("short notice, odd hours, emergencies and permission excused, after the complaint", () => {
  const c = base();
  L.addEntry(c, { date: "2026-10-10", time: "21:30", noticeAt: "2026-10-10T09:00", reason: "inspection" });
  L.addEntry(c, { date: "2026-10-12", time: "23:00", reason: "emergency" });
  L.addEntry(c, { date: "2026-10-15", time: "10:00", permission: "yes" });
  L.addEntry(c, { date: "2026-10-20", time: "10:00", noticeAt: "2026-10-18T10:00", noticeHow: "text" });
  L.addEntry(c, { date: "2026-09-01", time: "10:00" });
  const A = L.analysis(c);
  assert.deepEqual([A.short, A.odd, A.after], [["E5", "E1"], ["E1"], ["E1"]]);
  assert.equal(A.rows.find(r => r.id === "E1").hours, 13);
  assert.equal(A.pattern, false);
  L.addEntry(c, { date: "2026-10-25" });
  assert.equal(L.analysis(c).pattern, true);
  assert.match(L.warnings(c).join(" "), /quiet enjoyment/);
});

test("notice period changes the result; letter deadline; drafts and the disclaimer", () => {
  const c = base();
  L.addEntry(c, { date: "2026-10-20", time: "10:00", noticeAt: "2026-10-19T10:00" });
  assert.deepEqual(L.analysis(c).short, []);
  L.set(c, { noticeHours: "48", letterOn: "2026-10-21" });
  assert.deepEqual(L.analysis(c).short, ["E1"]);
  assert.deepEqual(L.deadlineEntries(c).map(e => [e.id, e.due]), [["lne-reply", "2026-11-04"]]);
  assert.match(L.noticeHtml(c), /48 hours/);
  assert.match(L.logHtml(c), /short notice/);
  assert.match(L.housingHtml(c), /Acme/);
  assert.match(L.warnings(c).at(-1), /^Information, not legal advice\.$/);
});
