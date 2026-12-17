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

test("surprise bills: who's protected, what's owed, letters and the follow-up", () => {
  const c = {};
  assert.match(M.addBill(c, { provider: "X", surprise: "spa" }).error, /surprise is one of/);
  const er = M.addBill(c, { provider: "City ER Physicians", surprise: "emergency", charged: "3,000", insurancePaid: "800", inNetworkShare: "250", account: "E-1" }).bill;
  assert.deepEqual(M.status(er).surprise, { kind: "emergency", protected: true, reason: "", owe: 25000, over: 195000 });
  // a signed form doesn't give up emergency protection, and the form doesn't count for ancillary providers
  M.updateBill(c, er.id, { consent: true });
  assert.equal(M.status(er).surprise.protected, true);
  const anes = M.addBill(c, { provider: "Valley Anesthesia", surprise: "facility", patientBalance: "1,800", consent: true, ancillary: true }).bill;
  assert.equal(M.status(anes).surprise.protected, true);
  assert.equal(M.status(anes).surprise.over, null, "no cost sharing entered yet");
  const surg = M.addBill(c, { provider: "Dr. Lee", surprise: "facility", patientBalance: "900", consent: true }).bill;
  assert.equal(M.status(surg).surprise.reason, "consent");
  const self = M.addBill(c, { provider: "Self ER", surprise: "emergency", selfPay: true }).bill;
  assert.equal(M.status(self).surprise.reason, "selfPay");
  assert.equal(M.status(M.addBill(c, { provider: "Plain" }).bill).surprise, null);

  const w = M.warnings(c, { today: "2026-05-01" }).join("\n");
  assert.match(w, /City ER Physicians: emergency care is covered by the No Surprises Act.*\$250\.00.*\$1,950\.00 too high/);
  assert.match(w, /Valley Anesthesia.*enter it from your plan's explanation of benefits/);
  assert.match(w, /Dr\. Lee: you signed a notice and consent form.*72 hours/);
  assert.match(w, /Self ER: balance-billing protection is for people whose plan covers/);

  const letter = M.surpriseHtml(er, { me: "Pat <Doe>", today: "2026-05-01" });
  assert.match(letter, /300gg-131/);
  assert.match(letter, /\$250\.00/);
  assert.match(letter, /Pat &lt;Doe&gt;/);
  assert.doesNotMatch(letter, /notice and consent/, "only for in-facility bills");
  assert.match(M.surpriseHtml(anes, {}), /did not sign a valid notice and consent/);
  const comp = M.surpriseComplaintHtml(er, { today: "2026-05-01" });
  assert.match(comp, /1-800-985-3059/);
  assert.match(comp, /Amount over what I owe: \$1,950\.00/);

  assert.deepEqual(M.deadlineEntries(c, { today: "2026-05-01" }).filter(e => e.kind === "medical-surprise"), []);
  M.updateBill(c, er.id, { disputeSentOn: "2026-05-02" });
  const d = DeadlineRules.list(c, { now: new Date("2026-05-03T12:00:00Z") }).find(e => e.kind === "medical-surprise");
  assert.equal(d.due, "2026-06-01");
});
