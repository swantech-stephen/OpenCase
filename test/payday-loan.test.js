const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/payday-loan");
const DeadlineRules = require("../modules/deadline-rules");

test("APR, fees and the stop-payment day skip weekends and federal holidays", () => {
  const c = {};
  assert.ok(P.set(c, { lender: "QuickCash", amount: "500", fee: "75", termDays: "14", rollovers: "3", nextPullOn: "2026-12-28", bank: "Main Street Bank", account: "4421" }).record);
  assert.strictEqual(P.apr(c), 391);
  // pull on Mon Dec 28: Sat, Sun and Christmas don't count, so Thu 24, Wed 23, Tue 22
  assert.strictEqual(P.stopBy(c), "2026-12-22");
  const T = P.totals(c);
  assert.strictEqual(T.fees, 30000); // the fee on the first term and each of 3 rollovers
  const W = P.warnings(c, { today: "2026-12-17" });
  assert.ok(W.some(w => w.includes("391%")));
  assert.ok(W.some(w => w.includes("Tuesday, December 22, 2026")));
  assert.ok(W.some(w => w.includes("rolled over 3 times")));
  assert.ok(!W.some(w => w.includes("more than you borrowed")));
  const d = DeadlineRules.list(c, { now: "2026-12-17" }).find(x => x.id === "pdl-stop");
  assert.ok(d && d.due === "2026-12-22");
  P.set(c, { stopPaymentOn: "2026-12-18" });
  assert.ok(!DeadlineRules.list(c, { now: "2026-12-17" }).some(x => x.id === "pdl-stop"));
  assert.ok(P.stopHtml(c, { name: "Pat Doe" }).includes("1005.10(c)"));
  assert.ok(P.revokeHtml(c).includes("ending 4421"));
});

test("the log: payments toward principal, failed pulls in a row, and removing", () => {
  const c = {};
  P.set(c, { amount: "400", fee: "60", termDays: "14" });
  assert.ok(P.addEntry(c, { date: "2026-01-15", type: "payment", amount: "100" }).entry);
  assert.strictEqual(P.totals(c).towardPrincipal, 4000);
  P.addEntry(c, { date: "2026-02-01", type: "failed" });
  const second = P.addEntry(c, { date: "2026-02-04", type: "failed" }).entry;
  assert.strictEqual(P.totals(c).failedInARow, 2);
  assert.ok(P.warnings(c).some(w => w.includes("CFPB's payday rule")));
  assert.ok(P.removeEntry(c, second.id).removed);
  assert.strictEqual(P.totals(c).failedInARow, 1);
  assert.ok(P.removeEntry(c, "nope").error);
  assert.ok(P.addEntry(c, { date: "Feb 4", type: "failed" }).error);
  assert.ok(P.addEntry(c, { date: "2026-02-04", type: "refund" }).error);
});

test("Military Lending Act, licensing, title loans, online lenders", () => {
  const c = {};
  P.set(c, { kind: "title", amount: "1000", fee: "250", termDays: "30", military: true, online: true, licensed: "no" });
  const W = P.warnings(c);
  assert.ok(W.some(w => w.includes("Military Lending Act")));
  assert.ok(W.some(w => w.includes("without the license")));
  assert.ok(W.some(w => w.includes("Car repossession")));
  assert.ok(W.some(w => w.includes("Online lenders")));
  assert.ok(W.pop().includes("not legal advice"));
  assert.ok(P.complaintHtml(c).includes("Military Lending Act"));
  P.set(c, { fee: "2" });
  assert.ok(!P.warnings(c).some(w => w.includes("Military Lending Act")));
});

test("bad input and empty cases", () => {
  const c = {};
  assert.ok(P.set(c, { kind: "pawn" }).error);
  assert.ok(P.set(c, { nextPullOn: "12/28/2026" }).error);
  assert.ok(P.set(c, { termDays: "0" }).error);
  assert.ok(P.set(c, { state: "Georgia" }).error);
  assert.strictEqual(P.apr(c), 0);
  assert.strictEqual(P.stopBy(c), "");
  assert.deepStrictEqual(P.deadlineEntries({}), []);
  assert.ok(P.planHtml({}).includes("extended payment plan"));
});
