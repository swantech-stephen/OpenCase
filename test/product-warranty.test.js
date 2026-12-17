const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/product-warranty");
const DeadlineRules = require("../modules/deadline-rules");

test("product warranty: set checks values; price is dollars in, cents stored, not multiplied on re-save", () => {
  const c = {};
  assert.match(P.set(c, { warrantyKind: "lifetime" }).error, /warrantyKind is one of/);
  assert.match(P.set(c, { boughtOn: "last May" }).error, /YYYY-MM-DD/);
  P.set(c, { product: "Fridge", price: "$1,299.99", unsafe: "true", demandDays: "abc" });
  P.set(c, { notes: "again" });
  const r = P.read(c);
  assert.strictEqual(r.price, 129999); assert.strictEqual(r.unsafe, true); assert.strictEqual(r.demandDays, 14);
});

test("repair requests: added in date order and removable", () => {
  const c = {};
  assert.match(P.addRepair(c, { date: "2099-01-01" }).error, /what you asked/);
  P.addRepair(c, { date: "2099-03-01", who: "maker", asked: "repair", answer: "denied" });
  const a = P.addRepair(c, { date: "2099-02-01", asked: "repair" }).repair;
  assert.deepStrictEqual(P.read(c).repairs.map(x => x.date), ["2099-02-01", "2099-03-01"]);
  assert.strictEqual(P.read(c).repairs[0].who, "seller");
  assert.deepStrictEqual(P.removeRepair(c, a.id), { removed: a.id });
  assert.match(P.removeRepair(c, "x").error, /No repair/);
});

test("dates: warranty end from delivery, 4-year limit, demand answer", () => {
  const c = {}; P.set(c, { boughtOn: "2099-01-10", deliveredOn: "2099-01-31", warrantyKind: "limited", warrantyMonths: "12", demandSentOn: "2099-06-01" });
  assert.deepStrictEqual(P.dates(c), { warrantyEnds: "2100-01-31", limitBy: "2103-01-31", demandAnswerBy: "2099-06-15" });
  P.set(c, { warrantyKind: "none" });
  assert.strictEqual(P.dates(c).warrantyEnds, "");
});

test("warnings: safety, as-is, full warranty refund, credit card, time limit", () => {
  const c = {}; P.set(c, { unsafe: true, injured: true, warrantyKind: "asIs", boughtOn: "2099-01-01" });
  let w = P.warnings(c, { today: "2099-02-01" }).join("\n");
  assert.match(w, /SaferProducts\.gov/); assert.match(w, /shorter time limit/); assert.match(w, /2308/); assert.match(w, /cpsc\.gov\/Recalls/); assert.match(w, /Information, not legal advice/);
  P.set(c, { warrantyKind: "full", warrantyMonths: "12", paidWith: "credit", price: "600", recallChecked: true });
  P.addRepair(c, { asked: "fix" }); P.addRepair(c, { asked: "fix again" });
  w = P.warnings(c, { today: "2099-02-01" }).join("\n");
  assert.match(w, /2304\(a\)\(4\)/); assert.match(w, /1666i/); assert.match(w, /2310\(d\)\(2\)/); assert.match(w, /runs to 2100-01-01/); assert.doesNotMatch(w, /cpsc\.gov\/Recalls/);
  assert.match(P.warnings(c, { today: "2104-01-01" }).join("\n"), /ended 2103-01-01/);
});

test("drafts: escaped, with the history and what is asked", () => {
  const c = {}; P.set(c, { product: "<b>Washer</b>", model: "W1", seller: "Big Store", maker: "Acme", boughtOn: "2099-01-01", price: "500", problem: "leaks", want: "refund", warrantyKind: "limited" });
  P.addRepair(c, { date: "2099-02-01", asked: "repair", answer: "no parts" });
  const n = P.noticeHtml(c, { today: "2099-03-01" });
  assert.match(n, /&lt;b&gt;Washer/); assert.doesNotMatch(n, /<b>Washer/); assert.match(n, /no parts/); assert.match(n, /refund the purchase price/);
  const d = P.demandHtml(c, { today: "2099-03-01" });
  assert.match(d, /refund \$500\.00/); assert.match(d, /Magnuson-Moss/); assert.match(d, /within 14 days/);
  assert.match(P.smallClaimsHtml(c, { name: "Pat" }), /Big Store<\/?\w*>? and Acme|Big Store and Acme/);
});

test("deadlines: future only, none when resolved", () => {
  const c = {}; P.set(c, { boughtOn: "2099-01-01", warrantyKind: "full", warrantyMonths: "6", demandSentOn: "2099-02-01" });
  const ids = DeadlineRules.list(c, { now: "2099-02-02" }).map(d => d.id);
  assert.ok(["pwy-warranty", "pwy-demand", "pwy-limit"].every(i => ids.includes(i)));
  assert.deepStrictEqual(P.deadlineEntries(c, { today: "2099-08-01" }).map(d => d.id), ["pwy-limit"]);
  P.set(c, { status: "resolved" });
  assert.deepStrictEqual(P.deadlineEntries(c, { today: "2099-02-02" }), []);
});
