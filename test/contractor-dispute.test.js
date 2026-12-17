const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/contractor-dispute");
const DeadlineRules = require("../modules/deadline-rules");

const job = () => {
  const c = {};
  C.set(c, { contractor: "Acme Roofing", scope: "replace the roof", contractOn: "2026-03-08", price: "12,000", finishBy: "2026-04-15" });
  C.addPayment(c, { on: "2026-03-08", amount: "6,000", method: "check", note: "Check 1042" });
  C.addPayment(c, { on: "2026-03-20", amount: "3,000", method: "cash" });
  return c;
};

test("validation and payments", () => {
  const c = {};
  assert.match(C.addPayment(c, { on: "2026-01-01" }).error, /amount/);
  assert.match(C.addPayment(c, { on: "2026-01-01", amount: "5", method: "barter" }).error, /Method/);
  assert.match(C.set(c, { percentDone: 140 }).error, /0 to 100/);
  assert.match(C.addChangeOrder(c, { what: "Skylight" }).error, /amount/);
  const t = C.totals(job());
  assert.deepEqual([t.contract, t.paid, t.unpaid], [1200000, 900000, 300000]);
});

test("the claim: cost to finish, or overpaid by percent done, plus repairs", () => {
  const c = job();
  C.addChangeOrder(c, { on: "2026-03-15", what: "Extra decking", amount: "800" });
  C.addDefect(c, { where: "Kitchen", what: "Leak at the flashing", estimate: "1,200" });
  C.set(c, { percentDone: 50 });
  let t = C.totals(c);
  assert.equal(t.valueDone, 640000);
  assert.equal(t.overpaid, 260000);
  assert.equal(t.claim, 260000 + 120000);
  assert.match(t.basis, /value of the work done/);
  C.set(c, { completeCost: "8,500" });
  t = C.totals(c);
  assert.equal(t.claim, 850000 + 120000 - 380000);
  assert.match(t.basis, /cost to finish/);
});

test("warnings", () => {
  const c = job();
  C.addDefect(c, { what: "Shingles lifting" });
  C.addChangeOrder(c, { what: "Gutters", amount: "400" });
  C.addLienParty(c, { name: "Peach State Supply" });
  const w = C.warnings(c, { today: "2026-05-01" }).join(" | ");
  assert.match(w, /licensing board/);
  assert.match(w, /finished by 2026-04-15/);
  assert.match(w, /cash payment has no note/);
  assert.match(w, /written estimate/);
  assert.match(w, /Link photos/);
  assert.match(w, /isn't marked signed/);
  assert.match(w, /No lien waiver from Peach State Supply/);
});

test("demand letter and the deadline", () => {
  const c = job();
  C.set(c, { percentDone: 40, stoppedOn: "2026-03-25", license: "RBQA-1234", demandSentOn: "2026-05-01", demandDays: 10 });
  C.addDefect(c, { where: "Attic", what: "Nails <through> decking", estimate: "500" });
  const html = C.demandHtml(c, { me: "Jane Roe", today: "2026-05-01" });
  assert.match(html, /replace the roof for \$12,000\.00/);
  assert.match(html, /You stopped work on March 25, 2026, with about 40% of the work done/);
  assert.match(html, /Nails &lt;through&gt; decking/);
  assert.match(html, /I demand \$4,700\.00/);
  assert.match(html, /licensing board/);
  const e = DeadlineRules.list(c, { now: new Date("2026-05-02T12:00:00Z") }).find(x => x.kind === "contractor-demand");
  assert.equal(e.due, "2026-05-11");
});

test("case kind: contractor", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "The roofer never finished the remodel" } }).id, "contractor");
  assert.equal(K.suggest({ contractorDispute: { contractor: "Acme" } }).id, "contractor");
});
