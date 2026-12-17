const test = require("node:test");
const assert = require("node:assert");
const O = require("../modules/online-purchase");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and entries", () => {
  const c = {};
  assert.ok(O.set(c, { platform: "craigslist" }).error);
  assert.ok(O.set(c, { paidBy: "gold" }).error);
  assert.ok(O.set(c, { problem: "meh" }).error);
  assert.ok(O.set(c, { orderedOn: "yesterday" }).error);
  assert.ok(O.addEvent(c, { date: "x" }).error);
  assert.ok(O.addEvent(c, { date: "2099-01-01", kind: "fax" }).error);
  const e = O.addEvent(c, { date: "2099-01-02", who: "seller", said: "Shipped soon" }).event;
  assert.strictEqual(e.kind, "message");
  assert.ok(O.removeEvent(c, "nope").error);
  O.removeEvent(c, e.id);
  assert.strictEqual(O.read(c).events.length, 0);
});

test("windows count from the right date for each platform", () => {
  const c = {};
  O.set(c, { platform: "ebay", paidBy: "card", orderedOn: "2099-01-01", expectedOn: "2099-01-08", problem: "notreceived", item: "Camera", price: "250" });
  let w = O.windows(c, { today: "2099-01-10" });
  assert.deepStrictEqual(w.map(x => [x.key, x.by, x.daysLeft]), [["platform", "2099-02-07", 28], ["card", "2099-03-02", 51]]);
  O.set(c, { deliveredOn: "2099-01-09" });
  assert.strictEqual(O.windows(c, { today: "2099-01-10" })[0].by, "2099-02-08");
  O.set(c, { platform: "amazon", deliveredOn: "" });
  assert.strictEqual(O.windows(c, { today: "2099-01-10" })[0].by, "2099-04-08");
  O.set(c, { platform: "facebook", paidBy: "paypal" });
  w = O.windows(c, { today: "2099-01-10" });
  assert.deepStrictEqual(w.map(x => [x.key, x.by]), [["paypal", "2099-06-30"]]);
  O.set(c, { platform: "mercari", paidBy: "platform", deliveredOn: "2099-01-09" });
  assert.match(O.warnings(c, { today: "2099-01-10" }).join(" "), /Only 2 days left for the Mercari buyer protection/);
  O.set(c, { claimOpenedOn: "2099-01-10" });
  assert.strictEqual(O.windows(c, { today: "2099-01-10" })[0].done, true);
  assert.deepStrictEqual(O.deadlineEntries(c, { today: "2099-01-10" }), []);
});

test("warnings, drafts and deadlines", () => {
  const c = {};
  O.set(c, { platform: "etsy", paidBy: "bank", orderedOn: "2099-01-01", problem: "counterfeit", item: "Bag", seller: "<b>shop</b>" });
  const w = O.warnings(c, { today: "2099-01-05" }).join(" ");
  assert.match(w, /Zelle/); assert.match(w, /photos of labels/); assert.match(w, /not legal advice/);
  assert.match(O.sellerHtml(c, { name: "Pat" }), /Etsy Purchase Protection/);
  assert.ok(!O.sellerHtml(c, {}).includes("<b>shop"));
  assert.match(O.claimHtml(c, {}), /Fake or counterfeit/);
  O.set(c, { paidBy: "card", price: "80" });
  assert.match(O.cardHtml(c, {}), /\$80\.00/);
  const ids = DeadlineRules.list(c, { now: "2099-01-05" }).map(x => x.id);
  assert.ok(ids.includes("mkp-platform")); assert.ok(ids.includes("mkp-card"));
});
