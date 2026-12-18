// Tax preparer errors or fraud (#1033)
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/tax-preparer");

test("returns and notices validate", () => {
  const c = {};
  assert.match(T.addReturn(c, {}).error, /tax year/);
  assert.match(T.addReturn(c, { year: "2025", account: "mom" }).error, /account is one of/);
  const x = T.addReturn(c, { year: "2025", fee: "$450", promised: "3,200", received: "1800", account: "other", transfer: true }).item;
  assert.deepEqual([x.id, x.fee, x.promised, x.received, x.account, x.transfer, x.agreed], ["R1", 45000, 320000, 180000, "other", true, false]);
  assert.match(T.updateReturn(c, "R9", {}).error, /No return R9/);
  assert.match(T.addNotice(c, {}).error, /notice number/);
  assert.match(T.addNotice(c, { form: "CP2000", respondBy: "soon" }).error, /respondBy should be/);
  assert.equal(T.addNotice(c, { form: "CP2000", respondBy: "2026-12-25" }).item.id, "N1");
  assert.equal(T.updateNotice(c, "N1", { done: true }).item.done, true);
  assert.equal(T.remove(c, "N1").ok, true);
  assert.match(T.remove(c, "N1").error, /No return or notice/);
});

test("flags and deadlines", () => {
  const c = {}, today = "2026-12-18";
  T.set(c, { name: "Quick Tax", ptin: "" });
  T.addReturn(c, { year: "2025", fee: "450", promised: "3200", received: "1800", account: "other", transfer: true, falseItems: "Schedule C business" });
  T.addNotice(c, { form: "CP2000", date: "2026-11-20", respondBy: "2026-12-25" });
  T.addNotice(c, { from: "state", form: "Notice", respondBy: "2026-12-01" });
  const w = T.warnings(c, { today }).join("\n");
  for (const s of ["R1: the refund went to an account that isn't yours", "R1: fees taken", "$1,400.00 less", "R1: things on the return", "must sign the return", "N1 (CP2000): respond by December 25, 2026", "N2 (Notice): the respond-by date", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(T.deadlineEntries(c, { today }).map(e => e.id), ["tpr-N1-respond", "tpr-N2-respond"]);
  T.set(c, { signed: true, ptin: "P01234567" });
  T.updateReturn(c, "R1", { agreed: true });
  const A = T.analysis(c, { today });
  assert.deepEqual([A.ghost, A.rows[0].feesTaken], [false, false]);
});

test("drafts", () => {
  const c = {};
  T.set(c, { name: "Quick <Tax>", business: "QT LLC" });
  T.addReturn(c, { year: "2025", fee: "450", account: "other", transfer: true });
  assert.match(T.demandHtml(c, { name: "Pat" }), /Quick &lt;Tax&gt;, QT LLC[\s\S]*Tax year 2025: fee \$450\.00[\s\S]*fees taken from my refund[\s\S]*Pat/);
  assert.match(T.irsHtml(c), /did not sign[\s\S]*refund for 2025 was deposited/);
  assert.match(T.stateHtml(c), /Attorney General/);
});
