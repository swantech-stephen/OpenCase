const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/cosigner");
const DeadlineRules = require("../modules/deadline-rules");

test("account, payments, validation and warnings by kind and status", () => {
  const c = {};
  assert.ok(C.set(c, { kind: "boat" }).error);
  assert.ok(C.set(c, { status: "meh" }).error);
  assert.ok(C.set(c, { noticeGiven: "maybe" }).error);
  assert.ok(C.set(c, { onTime: "-1" }).error);
  assert.ok(C.addPayment(c, { amount: "0" }).error);
  C.set(c, { kind: "student", lender: "Big Bank", borrower: "Kim", onTime: "14" });
  let w = C.warnings(c).join(" ");
  assert.match(w, /owes the whole balance/); assert.match(w, /12 to 48 on-time/); assert.match(w, /so far: 14/); assert.match(w, /Information, not legal advice\.$/);
  C.set(c, { kind: "car", status: "sued", noticeGiven: "no" });
  w = C.warnings(c).join(" ");
  assert.match(w, /no co-signer release/); assert.match(w, /Debt lawsuit defense/); assert.match(w, /Notice to Cosigner/);
  C.set(c, { kind: "lease", status: "collections" });
  w = C.warnings(c).join(" ");
  assert.match(w, /guarantor/); assert.match(w, /verify the debt/); assert.doesNotMatch(w, /Notice to Cosigner/);
  C.addPayment(c, { on: "2027-03-01", amount: "400" });
  assert.strictEqual(C.addPayment(c, { on: "2027-02-01", amount: "1,200.50" }).payment.id, "P2");
  assert.deepStrictEqual(C.read(c).paid.map(x => x.id), ["P2", "P1"]);
  assert.strictEqual(C.analysis(c).paidByMe, 160050);
  assert.match(C.warnings(c).join(" "), /You've paid \$1,600\.50/);
  assert.ok(C.removePayment(c, "P9").error);
});

test("requests, deadlines and drafts", () => {
  const c = {};
  C.set(c, { kind: "student", lender: "Big <Bank>", borrower: "Kim", account: "1234", status: "behind", historyAskedOn: "2027-01-01", releaseAskedOn: "2027-01-10", responseDays: "20", onTime: "3" });
  C.addPayment(c, { on: "2027-01-05", amount: "250" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "cosigner").map(e => [e.id, e.due]).sort(), [["csg-history", "2027-01-21"], ["csg-release", "2027-01-30"]]);
  assert.match(C.warnings(c, { today: "2027-02-01" }).join(" "), /No payment history by 2027-01-21/);
  C.set(c, { historyGotOn: "2027-01-15", releaseAnswer: "Denied: needs 24 payments" });
  assert.strictEqual(DeadlineRules.list(c).filter(e => e.kind === "cosigner").length, 0);
  const r = C.releaseHtml(c, { today: "2027-01-10" });
  assert.match(r, /Big &lt;Bank&gt;/); assert.match(r, /3 on-time payments/); assert.match(r, /reasons in writing/);
  assert.match(C.historyHtml(c, {}), /Notice to Cosigner/);
  const b = C.borrowerHtml(c, { today: "2027-02-01" });
  assert.match(b, /behind on payments/); assert.match(b, /repay me \$250\.00 by February 21, 2027/); assert.match(b, /co-signer release or refinance/);
});
