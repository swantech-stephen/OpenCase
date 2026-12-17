const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/fee-motion");
const TimeCosts = require("../modules/time-costs");
const DeadlineRules = require("../modules/deadline-rules");

const base = law => {
  const c = { caseInfo: { jurisdiction: law }, rulings: [{ id: "R1", kind: "judgment", enteredOn: "2026-06-01", title: "Final judgment" }], timeline: [
    { date: "2026-02-01", event: "Defendant refused to produce the lease despite the order. #[Exhibit 3, Pg 1]" },
    { date: "2026-02-05", event: "The parties met." }
  ] };
  TimeCosts.add(c, { kind: "cost", date: "2026-01-02", amount: "$200", category: "Filing fees", description: "Filing fee", receipt: "ex-1" });
  TimeCosts.add(c, { kind: "cost", date: "2026-03-02", amount: "$45.50", category: "Copies and printing", description: "Copies" });
  return c;
};

test("deadlines run from the final ruling: 14 days federal, 45 days Georgia", () => {
  const us = base("US");
  assert.strictEqual(F.finalOn(us), "2026-06-01");
  assert.deepStrictEqual(F.deadlines(us, "US").map(d => [d.id, d.due]), [["rule54", "2026-06-15"]]);
  const ga = base("GA");
  F.set(ga, { grounds: ["9-15-14", "13-6-11"] });
  assert.deepStrictEqual(F.deadlines(ga, "GA").map(d => [d.id, d.due]), [["9-15-14", "2026-07-16"], ["13-6-11", ""]]);
  assert.ok(DeadlineRules.list(ga, { now: new Date("2026-06-02T12:00:00Z") }).some(d => d.id === "fees-9-15-14" && d.due === "2026-07-16"));
  F.set(ga, { filedOn: "2026-06-20" });
  assert.strictEqual(F.deadlineEntries(ga, { law: "GA", today: "2026-06-02" }).length, 0);
});

test("totals split fees from expenses and honor exclusions", () => {
  const c = base("US");
  TimeCosts.add(c, { kind: "time", date: "2026-03-03", hours: 2, rate: "$100", who: "Counsel", description: "Motion" });
  assert.deepStrictEqual(F.totals(c), { fees: 20000, expenses: 24550, total: 44550, hours: 2, count: 3 });
  const copies = F.lines(c).find(l => l.description === "Copies");
  F.set(c, { excluded: [copies.id] });
  assert.strictEqual(F.totals(c).expenses, 20000);
  assert.ok(F.missing(c, { law: "US", today: "2026-06-02" }).some(m => /without a lawyer/.test(m)));
});

test("bad-faith facts are suggested; the papers cite the grounds and the total", () => {
  const c = base("GA");
  assert.deepStrictEqual(F.factCandidates(c).map(f => f.index), [0]);
  F.set(c, { grounds: ["9-15-14"] });
  assert.ok(F.missing(c, { law: "GA", today: "2026-06-02" }).some(m => /Pick the facts/.test(m)));
  F.set(c, { facts: [0] });
  const m = F.motionHtml(c, { law: "GA", exhibitOf: r => (r === "ex-1" ? "Exhibit 1" : "") });
  assert.match(m, /O\.C\.G\.A\. § 9-15-14/);
  assert.match(m, /\$245\.50/);
  assert.match(m, /refused to produce the lease despite the order\. \(Exhibit 3, Pg 1\)/);
  assert.match(m, /Exhibit 1/);
  assert.match(F.declarationHtml(c, { law: "GA", name: "Pat" }), /Notary Public/);
  assert.match(F.declarationHtml(c, { law: "US" }), /penalty of perjury/);
  assert.match(F.proposedOrderHtml(c, { law: "GA" }), /\$245\.50/);
});

test("past the deadline, and Rule 54 needs a basis", () => {
  const c = base("US");
  const m = F.missing(c, { law: "US", today: "2026-07-01" });
  assert.ok(m.some(x => /ended on 2026-06-15/.test(x)));
  assert.ok(m.some(x => /statute, rule or contract/.test(x)));
});
