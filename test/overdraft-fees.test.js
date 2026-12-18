// Overdraft and bank fees (#1019)
const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../modules/overdraft-fees");

const seed = () => {
  const c = {};
  O.set(c, { bank: "Big Bank", account: "123456789", optIn: "no" });
  for (const [d, m, a, ch, type] of [["2026-11-02", "Gym", 50, "ach", "nsf"], ["2026-11-05", "Gym", 50, "ach", "nsf"], ["2026-11-03", "Cafe", 4.5, "debit"], ["2026-11-03", "Gas", 30, "debit"], ["2026-11-03", "Shop", 12, "debit"], ["2026-11-03", "ATM", 20, "atm"]])
    O.addFee(c, { date: d, amount: 35, merchant: m, txnAmount: a, channel: ch, type: type || "overdraft", statementOn: "2026-11-30" });
  return c;
};

test("set masks the account and addFee validates", () => {
  const c = {};
  assert.equal(O.set(c, { account: "123456789" }).record.account, "…6789");
  assert.match(O.set(c, { optIn: "maybe" }).error, /optIn/);
  assert.match(O.addFee(c, {}).error, /date/);
  assert.match(O.addFee(c, { date: "2026-01-01" }).error, /amount/);
  assert.match(O.addFee(c, { date: "2026-01-01", amount: 35, channel: "pigeon" }).error, /channel is one of/);
  assert.equal(O.addFee(c, { date: "2026-01-01", amount: "$35" }).item.amount, 3500);
  assert.match(O.updateFee(c, "F9", {}).error, /No fee/);
  assert.equal(O.removeFee(c, "F1").ok, true);
});

test("analysis flags no opt-in, repeats, many in a day and the 60-day window", () => {
  const c = seed(), A = O.analysis(c, { today: "2027-01-25" });
  assert.deepEqual(A.noOptIn, ["F3", "F4", "F5", "F6"]);
  assert.deepEqual(A.repeat, [["F1", "F2"]]);
  assert.deepEqual(A.manyInDay.map(d => d.date), ["2026-11-03"]);
  assert.equal(A.near.length, 6);
  assert.deepEqual([A.total, A.owed], [21000, 21000]);
  O.updateFee(c, "F3", { refunded: 35 });
  O.updateFee(c, "F4", { disputedOn: "2027-01-02" });
  const B = O.analysis(c, { today: "2027-02-01" });
  assert.deepEqual([B.noOptIn.includes("F3"), B.missed.includes("F4"), B.overdue, B.owed], [false, false, ["F4"], 17500]);
});

test("warnings, drafts and deadlines", () => {
  const c = seed();
  const w = O.warnings(c, { today: "2027-01-25" }).join(" ");
  assert.match(w, /without an opt-in/);
  assert.match(w, /re-presented/);
  assert.match(w, /4 fees on November 3, 2026/);
  assert.match(w, /Information, not legal advice\.$/);
  assert.match(O.refundHtml(c, {}), /Total: \$210\.00/);
  assert.match(O.errorHtml(c, {}), /never opted in/);
  assert.match(O.cfpbHtml(c, {}), /Big Bank/);
  assert.deepEqual(O.deadlineEntries(c).map(e => [e.id, e.due, e.count]), [["odf-error-2027-01-29", "2027-01-29", 6]]);
  O.updateFee(c, "F1", { disputedOn: "2027-01-10" });
  assert.ok(O.deadlineEntries(c).some(e => e.id === "odf-F1-reply" && e.due === "2027-01-20"));
});
