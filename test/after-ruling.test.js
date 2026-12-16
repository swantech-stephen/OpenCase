const test = require("node:test");
const assert = require("node:assert");
const AR = require("../modules/after-ruling");
const DR = require("../modules/deadline-rules");

const fed = () => ({ caseInfo: { jurisdiction: "US" } });

test("a federal judgment: alter or amend and new trial in 28 days, appeal in 30, relief within a year", () => {
  const p = AR.paths(fed(), { kind: "judgment", enteredOn: "2027-01-04" });
  const by = id => p.find(x => x.id === id);
  assert.strictEqual(by("alter").due, "2027-02-01");
  assert.strictEqual(by("alter").cite, "Fed. R. Civ. P. 59(e)");
  assert.strictEqual(by("new-trial").due, "2027-02-01");
  assert.strictEqual(by("appeal").due, "2027-02-03");
  assert.strictEqual(by("relief").due, "2028-01-04");
});

test("an order before judgment: reconsider, no counted limit; Georgia and other states", () => {
  const p = AR.paths(fed(), { kind: "order", enteredOn: "2027-01-04" });
  assert.deepStrictEqual(p.map(x => x.id), ["reconsider"]);
  assert.strictEqual(p[0].due, "");
  const ga = AR.paths({ caseInfo: { jurisdiction: "GA" } }, { kind: "judgment", enteredOn: "2027-01-04" });
  assert.strictEqual(ga.find(x => x.id === "new-trial").due, "2027-02-03");
  assert.strictEqual(ga.find(x => x.id === "appeal").cite, "O.C.G.A. § 5-6-38(a)");
  const oh = AR.paths({ caseInfo: { jurisdiction: "OH" } }, { kind: "judgment", enteredOn: "2027-01-04" });
  assert.ok(oh.every(x => !x.due && !x.cite));
});

test("add needs a title and the entry date; grounds need a reason and details", () => {
  const c = fed();
  assert.match(AR.add(c, {}).error, /Name the order/);
  assert.match(AR.add(c, { title: "Order" }).error, /date it was entered/);
  const { ruling } = AR.add(c, { title: "Order denying motion to compel", enteredOn: "2027-01-04" });
  assert.strictEqual(ruling.id, "RL1");
  assert.match(AR.addGround(c, ruling.id, "law", "").error, /specifically/);
  assert.match(AR.addGround(c, ruling.id, "nope", "x").error, /reason/);
  AR.addGround(c, ruling.id, "overlooked", "The order says no requests were served.\n\nThe certificate of service shows they were.");
  AR.addGround(c, ruling.id, "law", "Rule 26(b)(1) allows discovery relevant to any claim.");
  const html = AR.motionHtml(c, { ...ruling, summary: "denied the motion to compel." }, { we: "Ann Doe" });
  assert.match(html, /A\. The Order overlooked a material fact/);
  assert.match(html, /B\. The Order rests on a clear error of law/);
  assert.match(html, /Fed\. R\. Civ\. P\. 54\(b\)/);
  assert.match(html, /certificate of service shows/);
  assert.strictEqual(AR.title(ruling), "Motion for Reconsideration");
  assert.strictEqual(AR.title({ path: "alter" }), "Motion to Alter or Amend Judgment");
});

test("a judgment's soonest limit shows on the deadline list until something is filed", () => {
  const c = { ...fed(), partyRole: "PLAINTIFF" };
  const { ruling } = AR.add(c, { title: "Final judgment", kind: "judgment", enteredOn: "2027-01-04" });
  let d = DR.list(c, { now: "2027-01-10" }).find(x => x.kind === "ruling");
  assert.ok(d, "deadline listed");
  assert.strictEqual(d.due, "2027-02-01");
  assert.strictEqual(AR.daysLeft(c, ruling, "2027-01-10"), 22);
  AR.edit(c, ruling.id, { filedOn: "2027-01-20" });
  d = DR.list(c, { now: "2027-01-10" }).find(x => x.kind === "ruling");
  assert.strictEqual(d, undefined);
});
