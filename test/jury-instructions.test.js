const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/jury-instructions");
const B = require("../modules/case-board");
const { DEMO_CASES } = require("../modules/demo-cases");
const clone = o => JSON.parse(JSON.stringify(o));

test("one instruction per claim, with the board's elements; verdict damages from the damages table", () => {
  const c = clone(DEMO_CASES.pigs.data);
  const first = c.counts[0];
  const el = B.addElement ? B.addElement(c, first.id, "Defendant entered Lot 1 #[Exhibit 1, Pg 1]") : null;
  const claims = J.claims(c);
  assert.strictEqual(claims.length, c.counts.filter(Boolean).length);
  if (el) {
    assert.ok(claims[0].hasElements);
    assert.ok(claims[0].elements.includes("Defendant entered Lot 1"));
  }
  assert.ok(claims.every(x => ["PLAINTIFF", "DEFENDANT"].includes(x.side)));
  assert.deepStrictEqual(J.verdict({ counts: [] }).damages, ["Damages"]);
  c.damages = { lines: [{ id: "d1", category: "Out-of-pocket", description: "x", amount: 41200 }] };
  assert.deepStrictEqual(J.verdict(c).damages, ["Out-of-pocket"]);
});
