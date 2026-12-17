const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/storage-lien");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and entries", () => {
  const c = {};
  assert.ok(S.set(c, { saleOn: "Friday" }).error);
  assert.ok(S.set(c, { state: "Georgia" }).error);
  assert.ok(S.addCharge(c, { amount: "5" }).error);
  assert.ok(S.addCharge(c, { desc: "Rent" }).error);
  assert.ok(S.addNotice(c, { date: "x" }).error);
  assert.ok(S.addNotice(c, { date: "2099-01-01", how: "pigeon" }).error);
  const ch = S.addCharge(c, { desc: "Rent", amount: "$100", agree: "true" }).charge;
  assert.strictEqual(ch.agree, true);
  assert.ok(S.remove(c, "nope").error);
  S.remove(c, ch.id);
  assert.strictEqual(S.read(c).charges.length, 0);
});

test("totals, dates, warnings and drafts", () => {
  const c = {};
  S.set(c, { facility: "SafeBox", unit: "B12", saleOn: "2099-01-20", military: true });
  S.addNotice(c, { date: "2099-01-10", how: "certified", said: "Sale in 10 days" });
  S.addCharge(c, { desc: "December rent", amount: "120", agree: true });
  S.addCharge(c, { desc: "Lien fee", amount: "75" });
  assert.deepStrictEqual(S.totals(c), { listed: 19500, agreed: 12000, disputed: 7500, claimed: 19500 });
  assert.deepStrictEqual(S.dates(c, { today: "2099-01-12" }), { daysToSale: 8, payBy: "2099-01-19", noticeDays: 10, lastNoticeDays: 10 });
  const w = S.warnings(c, { today: "2099-01-12" }).join(" ");
  assert.match(w, /8 days away/); assert.match(w, /3958/); assert.match(w, /only 10 days before/); assert.match(w, /\$75\.00/); assert.match(w, /not legal advice/);
  assert.match(S.warnings(c, { today: "2099-01-25" }).join(" "), /has passed/);
  assert.match(S.disputeHtml(c, { name: "Pat" }), /I dispute \$75\.00 of it/);
  assert.match(S.disputeHtml(c, {}), /court order/);
  assert.match(S.postponeHtml(c, {}), /postpone/);
  assert.match(S.papersHtml(c, {}), /family photos/);
  assert.ok(!S.disputeHtml({ storageLien: { facility: "<b>x</b>" } }, {}).includes("<b>x"));
  assert.deepStrictEqual(DeadlineRules.list(c, { now: "2099-01-12" }).filter(x => x.id.startsWith("stg-")).map(x => x.due), ["2099-01-19"]);
});
