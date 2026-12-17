const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/their-subpoenas");
const DeadlineRules = require("../modules/deadline-rules");

const caseData = () => ({ timeline: [{ date: "March 3, 2024", event: "Lease signed" }, { date: "2025-01-05", event: "Lockout" }] });

test("adding needs a recipient and items; ids count up", () => {
  const c = caseData();
  assert.match(T.add(c, { recipient: "", items: "x" }).error, /Name/);
  assert.match(T.add(c, { recipient: "First Bank", items: "" }).error, /List/);
  assert.strictEqual(T.add(c, { recipient: "First Bank", items: "1. Statements\n2. Deposits" }).subpoena.id, "TS1");
  assert.deepStrictEqual(T.find(c, "ts1").items, ["Statements", "Deposits"]);
  assert.strictEqual(T.add(c, { recipient: "Acme Payroll", items: "W-2s" }).subpoena.id, "TS2");
});

test("flags: short time, no dates, too far back, privilege, medical, other people", () => {
  const c = caseData();
  const s = T.add(c, { recipient: "Riverside Hospital", noticedOn: "2026-06-01", complyOn: "2026-06-08", items: [
    "Any and all records for Plaintiff",
    "Statements for 2015 through 2025",
    "Emails with Plaintiff's attorney",
    "Statements for joint accounts held with Plaintiff's spouse"
  ] }).subpoena;
  const keys = T.flags(c, s).map(f => f.key);
  for (const k of ["time", "broad-0", "early-1", "privilege-2", "others-3", "medical-0"]) assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes("broad-1"), "a dated request isn't flagged as having no dates");
  T.edit(c, s.id, { decisions: { "privilege-2": false } });
  assert.ok(!T.kept(c, s).some(f => f.key === "privilege-2"));
});

test("object by the earlier of the compliance date and 14 days after service; on the deadline list", () => {
  const c = caseData();
  const s = T.add(c, { recipient: "First Bank", noticedOn: "2026-06-01", complyOn: "2026-06-30", items: "Statements" }).subpoena;
  assert.deepStrictEqual(T.objectBy(s), { objectBy: "2026-06-15", quashBy: "2026-06-30" });
  T.edit(c, s.id, { complyOn: "2026-06-10" });
  assert.strictEqual(T.objectBy(s).objectBy, "2026-06-10");
  assert.ok(DeadlineRules.list(c, { now: new Date("2026-06-02T12:00:00Z") }).some(d => d.id === "their-subpoena-TS1" && d.due === "2026-06-10"));
  s.produced = ["x"];
  assert.strictEqual(T.deadlineEntries(c, { today: "2026-06-02" }).length, 0);
});

test("the papers list the kept grounds by request", () => {
  const c = caseData();
  const s = T.add(c, { recipient: "First Bank", noticedOn: "2026-06-01", complyOn: "2026-06-30", items: "Any and all records" }).subpoena;
  assert.match(T.objectionHtml(c, s, { sender: "Pat" }), /Request 1 \(“Any and all records”\)/);
  assert.match(T.motionHtml(c, s, { law: "GA" }), /O\.C\.G\.A\. § 9-11-45/);
  assert.match(T.motionHtml(c, s, { modify: true }), /modify the subpoena by limiting/);
  assert.match(T.proposedOrderHtml(c, s), /QUASHED/);
  T.edit(c, s.id, { decisions: { "broad-0": false } });
  assert.ok(T.missing(c, s).some(m => /No grounds kept/.test(m)));
});
