const test = require("node:test");
const assert = require("node:assert");
const Arbitration = require("../modules/arbitration");

const CLAUSE = "Any dispute arising out of this Agreement shall be resolved by binding arbitration administered under the AAA Consumer Rules, on an individual basis; class arbitrations are not permitted. Either party may bring an individual claim in small claims court instead. You may opt out by writing to us within 30 days.";

test("reads delegation, carve-out, class waiver and opt-out from the clause", () => {
  const ids = Arbitration.readClause(CLAUSE).map(f => f.id);
  for (const id of ["delegation", "carveOut", "classWaiver", "optOut"]) assert.ok(ids.includes(id), id);
  assert.deepStrictEqual(Arbitration.readClause("Disputes go to court in Cobb County.").map(f => f.id), []);
});

test("waiver: litigating first, and the time before asking", () => {
  const c = {};
  Arbitration.set(c, { side: "oppose", clause: CLAUSE, steps: ["answer", "discovery", "bogus"], appearedOn: "2026-01-01", demandedOn: "2026-06-01" });
  const w = Arbitration.waiverSigns(c);
  assert.strictEqual(w.signs.length, 3);
  assert.ok(w.strong);
  const warn = Arbitration.warnings(c, { law: "US" });
  assert.ok(warn.some(x => /Rent-A-Center/.test(x)));
  assert.ok(warn.some(x => /supports waiver/.test(x)));
  assert.ok(warn.some(x => /Coinbase/.test(x)));
  Arbitration.set(c, { side: "compel" });
  assert.ok(Arbitration.warnings(c).some(x => /given up by litigating first/.test(x)));
});

test("the motion to compel and the opposition", () => {
  const c = {};
  Arbitration.set(c, { side: "compel", clause: CLAUSE, source: "Customer Agreement § 14", agreed: "online", appearedOn: "2026-02-01" });
  const m = Arbitration.motionHtml(c, { law: "GA", role: "Defendant", other: "Plaintiff" });
  assert.match(m, /O\.C\.G\.A\. § 9-9-6/);
  assert.match(m, /Customer Agreement § 14/);
  assert.match(m, /Henry Schein/);
  assert.match(m, /Spizzirri/);
  Arbitration.set(c, { side: "oppose", grounds: ["waiver", "carveOut"], steps: ["merits"] });
  const o = Arbitration.motionHtml(c, { role: "Plaintiff" });
  assert.match(o, /1\. They gave up arbitration.*filed a motion on the merits/s);
  assert.match(o, /2\. The clause excludes.*small claims/s);
});
