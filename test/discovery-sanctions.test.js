// After a discovery order (#644): compliance tracking, costs from Time and costs, the motions and the deadline entry.
const test = require("node:test");
const assert = require("node:assert");
const DS = require("../modules/discovery-sanctions");
const TimeCosts = require("../modules/time-costs");
const DeadlineRules = require("../modules/deadline-rules");

test("an order needs its entry date; compliance status follows the dates and the answer", () => {
  const c = {};
  assert.ok(DS.add(c, { title: "x" }).error);
  const o = DS.add(c, { title: "Order granting motion to compel", enteredOn: "2026-03-01", complyBy: "2026-03-15" });
  assert.strictEqual(DS.status(o, "2026-03-10").state, "waiting");
  assert.strictEqual(DS.status(o, "2026-03-10").daysLeft, 5);
  assert.strictEqual(DS.status(o, "2026-03-15").state, "today");
  assert.strictEqual(DS.status(o, "2026-03-20").state, "overdue");
  DS.edit(c, o.id, { complied: "no", sanctions: ["expenses", "established", "bogus"] });
  assert.strictEqual(DS.status(o).state, "ignored");
  assert.deepStrictEqual(o.sanctions, ["expenses", "established"]);
});

test("costs count only out-of-pocket expenses since the dispute began, unless time is included", () => {
  const c = {};
  TimeCosts.add(c, { kind: "cost", date: "2026-01-01", amount: "10.00", category: "Copies and printing", description: "Old copies" });
  TimeCosts.add(c, { kind: "cost", date: "2026-02-10", amount: "25.50", category: "Copies and printing", description: "Motion copies" });
  TimeCosts.add(c, { kind: "time", date: "2026-02-11", hours: 2, rate: "100.00", description: "Drafting" });
  const o = DS.add(c, { enteredOn: "2026-03-01" });
  assert.strictEqual(DS.costs(c, o, { since: "2026-02-01" }).total, 2550);
  assert.strictEqual(DS.costs(c, o, { since: "2026-02-01", include: "both" }).total, 22550);
});

test("the motions cite the rule and list what was asked for", () => {
  const c = {};
  TimeCosts.add(c, { kind: "cost", date: "2026-02-10", amount: "25.50", description: "Motion copies" });
  const o = DS.add(c, { title: "Order granting motion to compel", enteredOn: "2026-03-01", complyBy: "2026-03-15" });
  DS.edit(c, o.id, { complied: "no", sanctions: ["expenses", "preclude"] });
  const s = DS.sanctionsHtml(c, o, { law: "GA", role: "Plaintiff", other: "Defendant", requests: ["Interrogatory No. 2"] });
  assert.match(s, /9-11-37\(b\)\(2\)/);
  assert.match(s, /Interrogatory No\. 2/);
  assert.match(s, /bar the disobedient party/i);
  assert.match(s, /\$25\.50/);
  const e = DS.expensesHtml(c, o, { law: "US", role: "Plaintiff", other: "Defendant" });
  assert.match(e, /37\(a\)\(5\)\(A\)/);
  assert.match(e, /out-of-pocket/);
  assert.match(DS.proposedOrderHtml(c, o, { kind: "sanctions", other: "Defendant", role: "Plaintiff" }), /GRANTED/);
});

test("the comply-by date is on the deadline list until compliance is recorded", () => {
  const c = { caseInfo: {} };
  const o = DS.add(c, { title: "Order on motion to compel", enteredOn: "2026-03-01", complyBy: "2026-03-15" });
  const has = () => DeadlineRules.list(c, { today: "2026-03-10" }).some(e => e.kind === "discovery-order");
  assert.ok(has());
  DS.edit(c, o.id, { complied: "yes" });
  assert.ok(!has());
});
