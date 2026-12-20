const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/repair-estimates");
const VehicleClaim = require("../modules/vehicle-claim");
const ContractorDispute = require("../modules/contractor-dispute");

// Made-up estimates
const BODY = [{ cite: "EX-1, Pg 1", text: `ABC Collision Center
Estimate of Record
Estimate Date: 10/02/2026
Line  Oper  Description                 Qty   Ext. Price
1     Repl  Front Bumper Cover          1     $425.00
2     Repl  Headlamp Assy LT            1     $310.00
Body Labor 5.3 hrs @ $58.00/hr                $307.40
Paint Labor 2.8 hrs @ $58.00/hr               $162.40
Paint Supplies                                $112.00
Subtotal                                      $1,316.80
Tax                                           $49.50
Grand Total                                   $1,366.30
Less Deductible                               $500.00` }];
const ADJUSTER = [{ cite: "EX-2, Pg 1", text: `Insurer's estimate
Prepared by: Pat Adjuster, Shield Mutual
Date: 10/05/2026
Bumper cover, front    1   $380.00
Body labor 4.0 hrs @ $52.00/hr   $208.00
Paint labor 2.8 hrs @ $52.00/hr  $145.60
Total                           $733.60` }];
const ROOF = [{ cite: "EX-3, Pg 1", text: `Smith Roofing LLC
Proposal
Date: November 1, 2026
Description                         Qty   Unit Price   Amount
Tear off existing shingles (sq)     22    $65.00       $1,430.00
Architectural shingles (sq)         22    $120.00      $2,640.00
Drip edge (lf)                      180   $2.50        $450.00
Labor                                                  $3,200.00
Subtotal                                               $7,720.00
Tax 7%                                                 $540.40
Total                                                  $8,360.40` }];

test("reads a body-shop estimate: writer, date, lines with labor hours and rate, totals; it adds up", () => {
  const e = R.readText(BODY);
  assert.strictEqual(e.writer, "ABC Collision Center");
  assert.strictEqual(e.date, "2026-10-02");
  assert.deepStrictEqual(e.lines.map(l => [l.desc, l.amount]), [["Repl Front Bumper Cover", 42500], ["Repl Headlamp Assy LT", 31000], ["Body Labor", 30740], ["Paint Labor", 16240], ["Paint Supplies", 11200]]);
  assert.deepStrictEqual([e.lines[2].hours, e.lines[2].rate, e.lines[2].kind], [5.3, 5800, "labor"]);
  assert.deepStrictEqual([e.lines[0].qty, e.lines[0].unit], [1, 42500]);
  assert.deepStrictEqual([e.subtotal, e.tax, e.total], [131680, 4950, 136630]);
  assert.match(e.totalQuote, /Grand Total\s+\$1,366\.30/);
  assert.ok(!e.lines.some(l => /deductible/i.test(l.desc)), "the deductible isn't a line");
  assert.deepStrictEqual(R.check(e), { linesSum: 131680, subtotal: 131680, tax: 4950, total: 136630, ok: true, problems: [] });
});

test("reads a contractor estimate with quantity × unit price, and says where it doesn't add up", () => {
  const e = R.readText(ROOF);
  assert.strictEqual(e.writer, "Smith Roofing LLC");
  assert.strictEqual(e.date, "2026-11-01");
  assert.deepStrictEqual(e.lines.map(l => [l.desc, l.qty, l.unit, l.amount]), [
    ["Tear off existing shingles (sq)", 22, 6500, 143000], ["Architectural shingles (sq)", 22, 12000, 264000], ["Drip edge (lf)", 180, 250, 45000], ["Labor", null, null, 320000]]);
  const c = R.check(e);
  assert.strictEqual(c.ok, false);
  assert.deepStrictEqual(c.problems, ["The subtotal plus tax comes to $8,260.40, but the total printed is $8,360.40 (a difference of $100.00)."]);
});

test("compares two estimates line by line: matched, priced differently, missing from one", () => {
  const ours = R.readText(BODY), theirs = R.readText(ADJUSTER);
  const c = R.compare(theirs, ours);
  assert.deepStrictEqual(c.matched.map(m => [m.a.desc, m.b.desc, m.diff]), [["Bumper cover, front", "Repl Front Bumper Cover", 4500], ["Body labor", "Body Labor", 9940], ["Paint labor", "Paint Labor", 1680]]);
  assert.strictEqual(c.priced.length, 3);
  assert.deepStrictEqual(c.onlyB.map(l => l.desc), ["Repl Headlamp Assy LT", "Paint Supplies"]);
  assert.deepStrictEqual(c.onlyA, []);
  assert.strictEqual(c.totalDiff, 136630 - 73360);
});

test("attaches to a vehicle repair visit and a contractor defect; the model's lines must show their amount", () => {
  const c = {};
  VehicleClaim.addVisit(c, { inOn: "2026-10-01", problem: "Front end damage" });
  const { estimate } = R.add(c, R.readText(BODY), { exhibitUid: "u1", exhibitId: "Exhibit 4", cite: "Exhibit 4" });
  assert.deepStrictEqual(R.targets(c).map(t => t.label), ["Vehicle claim", "Vehicle repair visit 2026-10-01: Front end damage"]);
  const v = R.targets(c)[1];
  const r = R.attach(c, estimate.id, "vehicle", v.ref);
  assert.strictEqual(r.label, "Vehicle repair visit 2026-10-01: Front end damage");
  assert.deepStrictEqual(c.vehicleClaim.visits[0].exhibitIds, ["Exhibit 4"]);
  assert.deepStrictEqual(R.forTarget(c, "vehicle").map(e => e.id), ["RE1"]);
  assert.ok(R.attach(c, estimate.id, "tenant", "P1").error);

  ContractorDispute.set(c, { contractor: "Smith Roofing" });
  const roof = R.add(c, R.readText(ROOF), { exhibitUid: "u3", exhibitId: "Exhibit 6" }).estimate;
  const a = R.attach(c, roof.id, "contractor", "new");
  assert.ok(!a.error, a.error);
  const d = ContractorDispute.read(c).defects[0];
  assert.deepStrictEqual([d.estimate, d.exhibitIds], [836040, ["Exhibit 6"]]);
  // Reading the same exhibit again keeps where it's attached
  R.add(c, R.readText(ROOF), { exhibitUid: "u3", exhibitId: "Exhibit 6" });
  assert.deepStrictEqual(R.get(c, roof.id).attachedTo, { kind: "contractor", ref: d.id });

  const m = R.fromModel({ writer: "ABC Collision Center", date: "10/02/2026", subtotal: "", tax: "", total: "1366.30", total_quote: "Grand Total $1,366.30", total_page: 1, lines: [
    { description: "Front Bumper Cover", quantity: "1", unit_price: "425", hours: "", rate: "", amount: "425.00", quote: "Front Bumper Cover 1 $425.00", page: 1 },
    { description: "Frame pull", quantity: "", unit_price: "", hours: "3", rate: "90", amount: "270", quote: "Frame pull 3.0 hrs $270.00", page: 1 }] }, BODY);
  assert.deepStrictEqual(m.lines.map(l => l.desc), ["Front Bumper Cover"]);
  assert.strictEqual(m.total, 136630);
  assert.ok(R.looksLike(BODY[0].text) && R.looksLike(ROOF[0].text));
});
