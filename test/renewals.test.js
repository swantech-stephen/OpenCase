const test = require("node:test");
const assert = require("node:assert");
const Renewals = require("../modules/renewals");
const DeadlineRules = require("../modules/deadline-rules");

test("renewals: add needs a name and a date, and takes the kind's usual cycle", () => {
  const c = {};
  assert.match(Renewals.add(c, { due: "2027-01-01" }).error, /name/);
  assert.match(Renewals.add(c, { title: "Permit", due: "soon" }).error, /date/);
  const { item } = Renewals.add(c, { title: "Food handler permit", kind: "permit", due: "2027-03-31", number: "FH-1" });
  assert.strictEqual(item.every, 12);
  assert.strictEqual(item.notice, 0);
  const lease = Renewals.add(c, { title: "Barn lease", kind: "lease", due: "2027-06-30" }).item;
  assert.strictEqual(lease.every, 0);
  assert.strictEqual(lease.notice, 60);
  assert.strictEqual(Renewals.noticeBy(lease), "2027-05-01");
  assert.strictEqual(Renewals.add(c, { title: "Odd", kind: "nope", due: "2027-01-01", every: "3" }).item.kind, "other");
});

test("renewals: marking renewed moves a repeating item to its next date, past today, and finishes a one-time one", () => {
  const c = {};
  const p = Renewals.add(c, { title: "License", kind: "license", due: "2025-01-31", every: 1 }).item;
  Renewals.markRenewed(c, p.id, { on: "2025-03-15" });
  assert.strictEqual(p.due, "2025-03-31");          // keeps the original day: Jan 31 → Feb 28 → Mar 31
  assert.strictEqual(p.history.length, 1);
  const w = Renewals.add(c, { title: "Tractor warranty", kind: "warranty", due: "2026-05-01" }).item;
  Renewals.markRenewed(c, w.id, { on: "2026-04-01" });
  assert.strictEqual(w.done, true);
  assert.strictEqual(Renewals.addMonths("2024-01-31", 1), "2024-02-29");
  assert.strictEqual(Renewals.addMonths("2024-11-30", 3), "2025-02-28");
});

test("renewals: they show in the deadline list, with the notice date before a lease ends", () => {
  const c = { caseInfo: {} };
  Renewals.add(c, { title: "Barn lease", kind: "lease", due: "2027-06-30", who: "Smith Farms" });
  Renewals.add(c, { title: "Pesticide applicator license", kind: "certification", due: "2027-02-01" });
  const rows = DeadlineRules.list(c, { now: "2027-01-20" }).filter(d => d.type === "renewal");
  assert.deepStrictEqual(rows.map(r => [r.title, r.due]), [
    ["Renew: Pesticide applicator license", "2027-02-01"],
    ["Last day to give notice: Barn lease", "2027-05-01"],
    ["Lease renews or ends: Barn lease", "2027-06-30"]
  ]);
  assert.ok(rows[0].level != null, "warns within two weeks");
  // Once the notice date has passed, only the end date stays
  assert.strictEqual(DeadlineRules.list(c, { now: "2027-05-10" }).filter(d => d.type === "renewal").length, 2);
  assert.match(Renewals.summary(c, { today: "2027-03-01" }), /2027-02-01: Certification — Pesticide applicator license \[past due\]/);
});

test("renewals: update and remove", () => {
  const c = {};
  const r = Renewals.add(c, { title: "Insurance", kind: "insurance", due: "2027-01-01" }).item;
  assert.match(Renewals.update(c, r.id, { due: "" }).error, /needed/);
  Renewals.update(c, r.id, { due: "2027-02-01", who: "Farm Mutual" });
  assert.strictEqual(r.due, "2027-02-01");
  assert.strictEqual(r.who, "Farm Mutual");
  assert.ok(Renewals.remove(c, r.id));
  assert.strictEqual(Renewals.list(c).length, 0);
});
