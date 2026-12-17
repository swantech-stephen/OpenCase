const test = require("node:test");
const assert = require("node:assert");
const K = require("../modules/clerical-correction");

test("lists clerical mistakes, flags substantive ones, drafts", () => {
  const c = { rulings: [{ id: "R1", title: "Final Judgment", enteredOn: "2099-02-01" }] };
  K.set(c, { rulingId: "R1" });
  assert.deepEqual([K.state(c).title, K.state(c).enteredOn], ["Final Judgment", "2099-02-01"]);
  assert.ok(K.addMistake(c, { says: "Jon" }).error);
  K.addMistake(c, { says: "Jon Smyth", should: "John Smith", source: "the complaint's caption" });
  K.addMistake(c, { says: "$4,000", should: "$4,000 plus attorney fees" });
  const rv = K.review(c);
  assert.equal(rv[0].ok, true);
  assert.ok(rv[1].flags.some(f => /change to what the court decided/.test(f)));
  assert.ok(rv[1].flags.some(f => /Cite where the record/.test(f)));
  assert.match(K.motionHtml(c, { law: "GA", party: "Plaintiff" }), /O\.C\.G\.A\. § 9-11-60\(g\)/);
  assert.match(K.orderHtml(c), /Where the judgment reads "Jon Smyth," it should read "John Smith\."/);
  assert.match(K.orderHtml(c), /In all other respects the judgment remains unchanged/);
  K.set(c, { appealDocketedOn: "2099-02-20" });
  assert.match(K.warnings(c, { law: "US" }).join(" "), /appellate court's leave/);
  K.set(c, { appealDecided: true });
  assert.doesNotMatch(K.warnings(c, { law: "US" }).join(" "), /appellate court's leave/);
  K.removeMistake(c, "K2");
  assert.equal(K.state(c).mistakes.length, 1);
});
