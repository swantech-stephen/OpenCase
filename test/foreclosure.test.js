const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/foreclosure");

test("set: money, state and decision checks", () => {
  const c = {};
  assert.ok(F.set(c, { state: "ZZ" }).error);
  assert.ok(F.set(c, { decision: "maybe" }).error);
  F.set(c, { monthlyPayment: "1,450.50", amountBehind: "$7,252.50", servicer: "Acme Servicing" });
  const t = F.read(c);
  assert.strictEqual(t.monthlyPayment, 145050);
  assert.strictEqual(F.money(t.amountBehind), "$7,252.50");
});

test("dates: 120 days, 37 days before sale, 5 business days, 30-day decision, appeal and offer windows", () => {
  const c = {};
  F.set(c, { firstMissedOn: "2026-08-01", saleOn: "2027-06-01", applicationSentOn: "2026-12-18", applicationCompleteOn: "2027-01-04" });
  let d = F.dates(c);
  assert.strictEqual(d.firstFilingAfter, "2026-11-30");
  assert.strictEqual(d.protectedBy, "2027-04-24");
  assert.strictEqual(d.ackBy, "2026-12-25");
  assert.strictEqual(d.decisionBy, "2027-02-03");
  assert.ok(d.saleProtected);
  F.set(c, { decision: "denied", decisionOn: "2027-01-20" });
  assert.strictEqual(F.dates(c).appealBy, "2027-02-03");
  F.set(c, { decision: "offered" });
  assert.strictEqual(F.dates(c).acceptBy, "2027-02-03");
  F.set(c, { saleOn: "2027-02-20" }); // complete 47 days before: no appeal right, 7 days to accept
  d = F.dates(c);
  assert.strictEqual(d.acceptBy, "2027-01-27");
  F.set(c, { decision: "denied" });
  assert.strictEqual(F.dates(c).appealBy, "");
});

test("deadlines and letters", () => {
  const c = {};
  F.set(c, { saleOn: "2027-03-02" });
  const l = F.addLetter(c, { kind: "error", about: "Payment of Nov 1 not credited", sentOn: "2026-12-01" }).letter;
  assert.ok(F.addLetter(c, { kind: "error" }).error);
  assert.deepStrictEqual(F.letterDates(l), { ackBy: "2026-12-08", answerBy: "2027-01-12" });
  assert.deepStrictEqual(F.deadlineEntries(c, { today: "2026-12-17" }).map(e => e.id), ["fcl-protect", "fcl-sale", `fcl-letter-${l.id}`]);
  F.updateLetter(c, l.id, { answeredOn: "2026-12-20" });
  assert.deepStrictEqual(F.deadlineEntries(c, { today: "2026-12-17" }).map(e => e.id), ["fcl-protect", "fcl-sale"]);
  assert.ok(F.removeLetter(c, l.id).ok);
});

test("warnings: sale too close, 120 days, served, counselor, overdue letters", () => {
  const c = {};
  F.set(c, { state: "GA", firstMissedOn: "2026-10-01", saleOn: "2027-01-05", servedOn: "2026-12-10" });
  F.addLetter(c, { kind: "info", about: "Payment history", sentOn: "2026-10-01" });
  const w = F.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /19 days away, too close/);
  assert.match(w, /more than 120 days late/);
  assert.match(w, /Answer by the deadline on the summons/);
  assert.match(w, /Regulation O/);
  assert.match(w, /request for information \(Payment history\) was due/);
  assert.match(w, /first Tuesday/);
});

test("drafts", () => {
  const c = {};
  F.set(c, { servicer: "Acme Servicing", loanNumber: "12345", saleOn: "2027-03-02", decisionOn: "2027-01-20" });
  const l = F.addLetter(c, { kind: "error", about: "Late fee charged twice" }).letter;
  assert.match(F.applicationCoverHtml(c, { name: "Pat Doe" }), /Acme Servicing[\s\S]*12345[\s\S]*March 2, 2027[\s\S]*1024\.41\(b\)[\s\S]*Pat Doe/);
  assert.match(F.noticeOfErrorHtml(c, l.id), /1024\.35[\s\S]*Late fee charged twice/);
  assert.match(F.requestInfoHtml(c), /1024\.36/);
  assert.match(F.appealHtml(c), /January 20, 2027[\s\S]*different personnel/);
});
