const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/bill-of-costs");
const T = require("../modules/time-costs");

const make = () => {
  const c = {};
  T.add(c, { kind: "cost", date: "2026-01-05", category: "Filing fees", amount: "$405", description: "Complaint filing", receipt: "u1" });
  T.add(c, { kind: "cost", date: "2026-02-01", category: "Service of process", amount: "$75", description: "Sheriff" });
  T.add(c, { kind: "cost", date: "2026-03-01", category: "Expert fees", amount: "$1,000", description: "Engineer" });
  T.add(c, { kind: "cost", date: "2026-03-02", category: "Other", amount: "$12", description: "Postage" });
  T.add(c, { kind: "time", date: "2026-03-03", hours: 2, rate: "$100", description: "Research" });
  return c;
};

test("sorts costs into allowed, not allowed and check; flags missing receipts", () => {
  const c = make();
  const ls = B.lines(c);
  const by = d => ls.find(l => l.description === d);
  assert.equal(by("Complaint filing").allowed, true);
  assert.equal(by("Complaint filing").missingReceipt, false);
  assert.equal(by("Sheriff").missingReceipt, true);
  assert.equal(by("Engineer").allowed, false);
  assert.equal(by("Engineer").included, false);
  assert.equal(by("Postage").allowed, "check");
  assert.equal(by("Research").allowed, false);
  const t = B.totals(c);
  assert.equal(t.claimed, 40500 + 7500 + 1200);
  assert.equal(t.missingReceipts, 2);
  B.toggle(c, by("Postage").id, false);
  assert.equal(B.totals(c).claimed, 48000);
});

test("deadline from the judgment; body cites receipts and has the declaration", () => {
  const c = make();
  assert.equal(B.deadline(c, "US"), null);
  c.judgment = { enteredOn: "2026-06-01" };
  assert.deepEqual([B.deadline(c, "US").due, B.deadline(c, "US").days], ["2026-06-15", 14]);
  B.set(c, { days: 30 });
  assert.equal(B.deadline(c, "US").due, "2026-07-01");
  const html = B.body(c, { filer: "Plaintiff Jane Doe", exhibitOf: uid => (uid === "u1" ? "Exhibit 4" : "") });
  assert.match(html, /\(Exhibit 4\)/);
  assert.match(html, /Receipt to attach/);
  assert.match(html, /28 U\.S\.C\. § 1924/);
  assert.match(html, /judgment entered 2026-06-01/);
  assert.doesNotMatch(html, /Engineer/);
});

test("deadline list shows the bill of costs once opened, done when filed", () => {
  const DeadlineRules = require("../modules/deadline-rules");
  const c = make();
  c.judgment = { enteredOn: "2026-06-01" };
  assert.equal(DeadlineRules.list(c, { now: "2026-06-02" }).find(d => d.id === "bill-of-costs"), undefined);
  B.state(c);
  const d = DeadlineRules.list(c, { now: "2026-06-02" }).find(d => d.id === "bill-of-costs");
  assert.equal(d.due, "2026-06-15");
  B.set(c, { filed: true });
  assert.equal(DeadlineRules.list(c, { now: "2026-06-02" }).find(d => d.id === "bill-of-costs").done, true);
});
