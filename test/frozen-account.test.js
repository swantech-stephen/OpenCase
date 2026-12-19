const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/frozen-account");
const DeadlineRules = require("../modules/deadline-rules");

test("frozen account: validation, 60-day report and 10-business-day investigation", () => {
  const c = {};
  assert.ok(F.set(c, { frozenOn: "last week" }).error);
  assert.ok(F.set(c, { kind: "piggy" }).error);
  assert.ok(F.addContact(c, { said: "" }).error);
  assert.ok(F.addTransfer(c, { amount: "0" }).error);
  F.set(c, { provider: "PayFast", kind: "payment-app", balance: "3,240.50", frozenOn: "2027-01-04", holdDays: 180, reason: "risk review" });
  F.addContact(c, { on: "2027-01-05", channel: "chat", ticket: "88121", said: "Under review, no timeline" });
  const t1 = F.addTransfer(c, { on: "2027-01-02", amount: "400", to: "unknown user", statementOn: "2027-01-31" }).transfer;
  const t2 = F.addTransfer(c, { on: "2027-01-03", amount: "120", statementOn: "2027-01-31", reportedOn: "2027-02-05" }).transfer;
  assert.strictEqual(F.addBusinessDays("2027-02-05", 10), "2027-02-19");
  const A = F.analysis(c);
  assert.strictEqual(A.unauthorized, 52000); assert.strictEqual(A.holdEnds, "2027-07-03");
  let w = F.warnings(c, { today: "2027-02-22" }).join(" ");
  assert.match(w, new RegExp(`Report ${t1.id} \\(\\$400\\.00\\) in writing by 2027-04-01`));
  assert.match(w, new RegExp(`${t2.id} was reported 2027-02-05 and not credited`));
  assert.doesNotMatch(w, /crypto/); assert.match(w, /Information, not legal advice\.$/);
  F.set(c, { kind: "exchange" }); F.updateTransfer(c, t2.id, { creditedOn: "2027-02-21" });
  w = F.warnings(c, { today: "2027-08-01" }).join(" ");
  assert.match(w, /crypto account isn't settled/); assert.match(w, /passed the agreement's 180 days/); assert.match(w, /wasn't reported within 60 days/);
  assert.doesNotMatch(w, new RegExp(`${t2.id} was reported`));
});

test("frozen account: drafts and deadlines", () => {
  const c = {};
  F.set(c, { provider: "PayFast", account: "…7781", balance: "3240.50", frozenOn: "2027-01-04", holdDays: 180, demandSentOn: "2027-03-01" });
  F.addContact(c, { on: "2027-01-05", channel: "phone", ticket: "88121", said: "Under review" });
  F.addTransfer(c, { on: "2027-01-02", amount: "400", to: "j.doe", statementOn: "2027-01-31" });
  F.addTransfer(c, { amount: "120", statementOn: "2027-01-31", reportedOn: "2027-02-05" });
  assert.match(F.errorNoticeHtml(c, { name: "Sam Roe", today: "2027-02-10" }), /January 2, 2027: \$400\.00 to j\.doe/);
  const d = F.demandHtml(c, { name: "Sam Roe", today: "2027-03-01" });
  assert.match(d, /\$3,240\.50 is being held/); assert.match(d, /ticket 88121/); assert.match(d, /ended July 3, 2027/); assert.match(d, /March 15, 2027/);
  assert.match(F.complaintHtml(c), /Unauthorized transfers not credited: \$520\.00, reported on 2027-02-05/);
  const ids = DeadlineRules.list(c, { now: "2027-02-01" }).filter(e => e.kind === "frozen-account").map(e => [e.id, e.due]).sort();
  assert.deepStrictEqual(ids, [["fz-demand", "2027-03-15"], ["fz-hold-ends", "2027-07-03"], ["fz-investigate-T2", "2027-02-19"], ["fz-report-T1", "2027-04-01"]]);
  assert.ok(F.remove(c, "C1").removed); assert.ok(F.remove(c, "C9").error);
});

test("frozen account: a case kind", () => {
  const k = require("../modules/case-kinds").KINDS.find(x => x.id === "frozen-account");
  assert.ok(k && k.open === "openFrozenAccount" && k.data === "frozenAccount");
});
