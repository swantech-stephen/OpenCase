const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/divorce");
const DeadlineRules = require("../modules/deadline-rules");

test("record, steps, items and validation", () => {
  const c = {};
  assert.ok(D.set(c, { marriedOn: "6/1/2010" }).error);
  assert.ok(D.set(c, { role: "plaintiff" }).error);
  D.set(c, { role: "responding", spouse: "Sam", marriedOn: "2010-06-01", children: "true", agreed: "contested" });
  assert.deepStrictEqual(D.steps(c).map(s => s.id).filter(s => ["petition", "response", "parenting"].includes(s)), ["response", "parenting"]);
  assert.ok(D.check(c, "nope").error);
  D.check(c, "response");
  assert.strictEqual(D.steps(c).find(s => s.id === "response").done, true);
  assert.ok(D.addItem(c, {}).error);
  assert.ok(D.addItem(c, { what: "Car", type: "mine" }).error);
  const house = D.addItem(c, { what: "House", value: "$300,000", owed: "200000", holder: "both", type: "marital", to: "sell" }).item;
  D.addItem(c, { what: "Car", value: "10000", holder: "me", type: "marital", to: "me" });
  D.addItem(c, { kind: "debt", what: "Visa", value: "4000", holder: "both", type: "marital", to: "spouse" });
  D.addItem(c, { what: "Grandma's ring", value: "2000", holder: "me", type: "separate", why: "inheritance" });
  const k = D.addItem(c, { what: "Boat", value: "6000" }).item;
  const sum = D.totals(c);
  assert.strictEqual(sum.marital, 10600000);
  assert.strictEqual(sum.me, 6000000);
  assert.strictEqual(sum.spouse, 4600000);
  assert.strictEqual(sum.difference, 1400000);
  assert.strictEqual(sum.separateMine, 200000);
  assert.strictEqual(sum.unsure, 600000);
  assert.strictEqual(sum.unassigned, 600000);
  D.updateItem(c, k.id, { type: "marital", to: "spouse" });
  assert.strictEqual(D.totals(c).difference, 800000);
  assert.ok(D.updateItem(c, house.id, { to: "neighbor" }).error);
  assert.ok(D.removeItem(c, "nope").error);
  D.removeItem(c, k.id);
  assert.strictEqual(D.read(c).items.length, 4);
});

test("state rules, dates and warnings", () => {
  const tx = { caseInfo: { jurisdiction: "TX" }, divorce: { role: "responding", servedOn: "2026-03-02", filedOn: "2026-02-20" } };
  // 20 days after Mon 2026-03-02 is Sun 2026-03-22; the next Monday is 2026-03-23.
  assert.strictEqual(D.dates(tx).responseDue, "2026-03-23");
  assert.strictEqual(D.dates(tx).waitingEnds, "2026-04-21");
  const ca = { caseInfo: { jurisdiction: "CA" }, divorce: { role: "filing", servedOn: "2026-08-31", filedOn: "2026-08-01", myResidenceSince: "2026-01-15" } };
  assert.strictEqual(D.dates(ca).waitingEnds, "2027-02-28");
  assert.strictEqual(D.dates(ca).disclosureDue, "2026-09-30");
  assert.strictEqual(D.dates(ca).residencyMet, "2026-07-15");
  const w = D.warnings(tx, { today: "2026-03-10" }).join("\n");
  assert.match(w, /response is due 2026-03-23 \(by 10 a\.m\. on the Monday/);
  assert.match(w, /Community property/);
  assert.match(w, /Information, not legal advice\./);
  assert.match(D.warnings(tx, { today: "2026-04-01" }).join("\n"), /was due 2026-03-23/);
  const va = { caseInfo: { jurisdiction: "VA" }, divorce: { items: [{ what: "401(k)", value: 100, type: "unsure" }, { kind: "debt", what: "Loan", holder: "both", value: 1 }] } };
  const vw = D.warnings(va).join("\n");
  assert.match(vw, /one year living separate/);
  assert.match(vw, /QDRO/);
  assert.match(vw, /refinance or close joint/);
  assert.match(vw, /2 items aren't marked/);
  assert.strictEqual(D.state({ caseInfo: { jurisdiction: "ZZ" } }), null);
});

test("drafts and deadlines", () => {
  const c = { caseInfo: { jurisdiction: "FL" }, divorce: { role: "responding", spouse: "Sam <Lee>", marriedOn: "2010-06-01", servedOn: "2026-05-01", filedOn: "2026-04-20", children: true } };
  D.addItem(c, { what: "House", value: "300000", owed: "200000", type: "marital", to: "me", holder: "both" });
  D.addItem(c, { kind: "debt", what: "Visa", value: "4000", type: "marital", to: "spouse" });
  D.addItem(c, { what: "Ring", value: "2000", type: "separate", holder: "me", why: "gift" });
  assert.match(D.disclosureHtml(c, { name: "Pat" }), /Pat and Sam &lt;Lee&gt;[\s\S]*Financial Affidavit[\s\S]*House[\s\S]*\$300,000\.00[\s\S]*\$200,000\.00[\s\S]*Visa/);
  const dv = D.divisionHtml(c, { name: "Pat" });
  assert.match(dv, /\$100,000\.00/);
  assert.match(dv, /Difference: \$104,000\.00 more to Pat/);
  assert.match(dv, /Ring \(Me: gift\)/);
  const ag = D.agreementHtml(c, { name: "Pat" });
  assert.match(ag, /parenting plan/);
  assert.match(ag, /To Pat:<\/strong> House/);
  const ids = DeadlineRules.list(c, { now: "2026-05-02" }).map(d => d.id);
  assert.ok(ids.includes("dvc-response") && ids.includes("dvc-disclosure"));
  assert.strictEqual(D.deadlineEntries(c, { today: "2026-05-02" }).find(d => d.id === "dvc-response").due, "2026-05-21");
  D.check(c, "response");
  assert.ok(!D.deadlineEntries(c, { today: "2026-05-02" }).some(d => d.id === "dvc-response"));
});
