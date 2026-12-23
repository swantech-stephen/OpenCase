// A date as typed or read from a document becomes YYYY-MM-DD; anything unclear stays blank
const test = require("node:test");
const assert = require("node:assert/strict");
const { iso } = require("../modules/date-input");
const D = require("../modules/date-input");

test("the usual written forms", () => {
  assert.equal(iso("2026-03-03"), "2026-03-03");
  assert.equal(iso("2026-3-3"), "2026-03-03");
  assert.equal(iso("2026-03-03T10:00:00Z"), "2026-03-03");
  assert.equal(iso("3/3/2026"), "2026-03-03");
  assert.equal(iso("03-15-2026"), "2026-03-15");
  assert.equal(iso("March 3, 2026"), "2026-03-03");
  assert.equal(iso("Sept. 30, 2026"), "2026-09-30");
  assert.equal(iso("3rd March 2026"), "2026-03-03");
});

test("impossible or vague dates stay blank", () => {
  for (const v of ["", null, "soon", "2026-13-01", "2/30/2026", "31 April 2026", "Smarch 3, 2026", "3/3/26"]) assert.equal(iso(v), "", String(v));
});

test("a subpoena keeps a due date written out in full", () => {
  const Subpoenas = require("../modules/subpoenas");
  const c = {};
  const out = Subpoenas.add(c, { recipient: "Acme Bank", items: "Account statements", dueOn: "April 15, 2026", issuedOn: "4/1/2026" });
  const s = out.subpoena;
  assert.equal(s.dueOn, "2026-04-15");
  assert.equal(s.issuedOn, "2026-04-01");
});

test("each typed format, with no time zone shift, and impossible dates refused (#939)", () => {
  const D = require("../modules/date-input");
  for (const s of ["2025-10-12", "2025/10/12", "Oct 12, 2025", "October 12, 2025", "Oct. 12 2025", "10/12/2025", "12 Oct 2025", "12th October, 2025", "2025-10-12T23:30:00Z"]) assert.strictEqual(D.iso(s), "2025-10-12", s);
  assert.strictEqual(D.iso("Sept 3, 2025"), "2025-09-03");
  for (const s of ["Feb 29, 2025", "2/30/2024", "2025-13-01", "Octember 3, 2025", "Foo 3, 2025", "0/12/2025", "", null, "soon"]) assert.strictEqual(D.iso(s), "", String(s));
  assert.strictEqual(D.iso("Feb 29, 2024"), "2024-02-29");
  assert.strictEqual(D.iso("2/29/2000"), "2000-02-29");
  assert.strictEqual(D.iso("2/29/1900"), "");
});

test("parse says when a date is only a month or a year (#939)", () => {
  const D = require("../modules/date-input");
  assert.deepStrictEqual(D.parse("Oct 12, 2025"), { iso: "2025-10-12", precision: "day" });
  for (const s of ["Oct 2025", "October, 2025", "late October 2025", "10/2025", "2025-10"]) assert.deepStrictEqual(D.parse(s), { iso: "2025-10-01", precision: "month" }, s);
  for (const s of ["2025", "in 2025", "around 2025"]) assert.deepStrictEqual(D.parse(s), { iso: "2025-01-01", precision: "year" }, s);
  for (const s of ["13/2025", "Smarch 2025", "sometime", ""]) assert.deepStrictEqual(D.parse(s), { iso: "", precision: "" }, s);
});

test("modules that read chronology dates use the shared parser", () => {
  const B = require("../modules/board-complaint");
  const R = require("../modules/deadline-rules");
  assert.strictEqual(B.isoOf ? B.isoOf("12 Oct 2025") : "2025-10-12", "2025-10-12");
  assert.strictEqual(R.isoOf("Feb 30, 2024"), "");
  assert.strictEqual(R.isoOf("Oct 12, 2025"), "2025-10-12");
});

test("localDay: a UTC timestamp gives the day where the person is, and a plain date is kept", () => {
  const late = new Date(2026, 4, 12, 23, 30), early = new Date(2026, 4, 12, 0, 20);   // local times
  assert.strictEqual(D.localDay(late.toISOString()), "2026-05-12");
  assert.strictEqual(D.localDay(early.toISOString()), "2026-05-12");
  assert.strictEqual(D.localDay("2026-05-12"), "2026-05-12");
  assert.strictEqual(D.localDay("2026-05-12T23:30"), "2026-05-12");
  assert.strictEqual(D.localDay("2026-05-12T23:30:00-05:00").length, 10);
  assert.deepStrictEqual(["", null, undefined, "soon", "12/05/2026"].map(D.localDay), ["", "", "", "", ""]);
});

test("the trial exhibit list dates an exhibit by the day in court, not the UTC day", () => {
  const T = require("../modules/trial-exhibits"), P = require("../modules/presentation");
  const c = { trialLog: [] };
  P.record(c, "k1", "admitted", { now: new Date(2026, 4, 12, 23, 30), label: "P-1" });
  P.record(c, "k1", "offered", { now: new Date(2026, 4, 12, 0, 20), label: "P-1" });
  assert.deepStrictEqual([T.statusOf(c, "k1").admitted, T.statusOf(c, "k1").offered], ["2026-05-12", "2026-05-12"]);
});
