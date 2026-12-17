const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/medical-bills");
const DeadlineRules = require("../modules/deadline-rules");

test("bills, balances and validation", () => {
  const c = {};
  assert.match(M.addBill(c, {}).error, /Who/);
  assert.match(M.addBill(c, { provider: "X", serviceOn: "May 1" }).error, /YYYY/);
  const { bill } = M.addBill(c, { provider: "Mercy General", charged: "$4,200.00", insurancePaid: "2,000", adjustments: "1,100" });
  assert.equal(M.status(bill).balance, 110000);
  M.updateBill(c, bill.id, { patientBalance: "950.50" });
  assert.equal(M.totals(c).balance, 95050);
  assert.equal(M.money(-1234), "-$12.34");
});

test("importing itemized lines and the flags", () => {
  const c = {};
  const { bill } = M.addBill(c, { provider: "Mercy General", serviceOn: "2026-03-01", dischargeOn: "2026-03-03" });
  const r = M.importLines(c, bill.id, ["03/01/2026\t85025\tCBC with differential\t$48.00", "03/01/2026\t85025\tCBC with differential\t$48.00", "2026-03-05, 99238, Discharge day management, 210.00", "03/02/26  Misc  1  $75.00", "Header without amount"].join("\n"));
  assert.equal(r.added, 4);
  assert.equal(M.status(M.find(c, bill.id)).balance, 4800 + 4800 + 21000 + 7500, "no charges entered: the lines");
  const lines = M.find(c, bill.id).lines;
  assert.deepEqual([lines[0].code, lines[0].date, lines[0].amount], ["85025", "2026-03-01", 4800]);
  assert.equal(lines[3].date, "2026-03-02");
  const flags = M.lineFlags(M.find(c, bill.id)).map(f => f.why).join(" | ");
  assert.match(flags, /possible duplicate/);
  assert.match(flags, /after discharge/);
  assert.match(flags, /vague description/);
});

test("financial assistance window, No Surprises Act and deadlines", () => {
  const c = {};
  const { bill } = M.addBill(c, { provider: "Mercy General", nonprofit: true, firstBillOn: "2026-04-01", selfPay: true, estimate: "1,000", charged: "1,450" });
  const s = M.status(bill, { today: "2026-05-01" });
  assert.equal(s.faaDue, "2026-11-27");
  assert.equal(s.ecaFrom, "2026-07-30");
  assert.equal(s.nsa.eligible, true);
  assert.equal(s.nsa.dueOn, "2026-07-30");
  const w = M.warnings(c, { today: "2026-05-01" }).join(" ");
  assert.match(w, /apply for financial assistance until 2026-11-27/);
  assert.match(w, /\$450\.00 over the good-faith estimate/);
  assert.match(w, /itemized bill/);
  const kinds = DeadlineRules.list(c, { now: new Date("2026-05-01T12:00:00Z") }).map(e => e.kind);
  assert.ok(kinds.includes("medical-assistance") && kinds.includes("medical-dispute"), kinds.join(","));
  M.updateBill(c, bill.id, { charged: "1,300" });
  assert.equal(M.status(M.find(c, bill.id)).nsa.eligible, false, "under $400 over");
});

test("letters", () => {
  const c = {};
  const { bill } = M.addBill(c, { provider: "Mercy <General>", account: "A-77", serviceOn: "2026-03-01", dischargeOn: "2026-03-02", selfPay: true, estimate: "500", charged: "1,000" });
  M.importLines(c, bill.id, "03/05/2026\t99238\tDischarge\t$210.00");
  const req = M.itemizedRequestHtml(M.find(c, bill.id), { me: "Alex Roe", today: "2026-04-01" });
  assert.match(req, /Mercy &lt;General&gt;/);
  assert.match(req, /account A-77/);
  assert.match(req, /billing code/);
  const d = M.disputeHtml(M.find(c, bill.id), { today: "2026-04-01" });
  assert.match(d, /after discharge/);
  assert.match(d, /149\.620/);
  assert.match(M.assistanceCoverHtml(M.find(c, bill.id)), /financial assistance policy/);
});
