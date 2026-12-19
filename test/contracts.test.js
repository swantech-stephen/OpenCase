const test = require("node:test");
const assert = require("node:assert");
const K = require("../modules/contracts");
const DeadlineRules = require("../modules/deadline-rules");

test("contracts: agreements, obligations, who is behind", () => {
  const c = {};
  assert.ok(K.add(c, {}).error); assert.ok(K.add(c, { title: "X", side: "frenemy" }).error);
  assert.match(K.warnings(c).join(" "), /Add an agreement/);
  K.add(c, { title: "Hay supply", party: "Valley Co-op", side: "customer", signedOn: "2027-01-05" });
  assert.ok(K.addObligation(c, "K9", { what: "x" }).error); assert.ok(K.addObligation(c, "K1", {}).error); assert.ok(K.addObligation(c, "K1", { what: "x", who: "nobody" }).error);
  K.addObligation(c, "K1", { who: "us", what: "Deliver 200 bales", due: "2027-03-01" });
  K.addObligation(c, "K1", { who: "them", what: "Pay invoice 1042 net 30", due: "2027-04-01", amount: "$1,800" });
  K.add(c, { title: "Tractor lease", party: "AgriLease", side: "vendor" });
  K.addObligation(c, "K2", { who: "us", what: "Monthly payment", due: "2027-04-10", amount: "650" });
  assert.deepStrictEqual(K.read(c)[1].obligations.map(o => o.id), ["O3"], "obligation ids unique across contracts");
  let A = K.analysis(c, { today: "2027-04-05" });
  assert.deepStrictEqual([A.weLate, A.theyLate, A.owedToUs, A.weOwe, A.dueSoon], [["O1"], ["O2"], 180000, 65000, ["O3"]]);
  let w = K.warnings(c, { today: "2027-04-05" }).join(" ");
  assert.match(w, /We're behind on Hay supply: "Deliver 200 bales"/); assert.match(w, /Valley Co-op is behind: "Pay invoice 1042 net 30" was due 2027-04-01 \(\$1,800\.00\)/); assert.match(w, /attach the signed copy/);
  K.updateObligation(c, "O1", { done: true, doneOn: "2027-02-28" });
  assert.deepStrictEqual(K.analysis(c, { today: "2027-04-05" }).weLate, []);
  assert.strictEqual(K.read(c)[0].obligations[0].doneOn, "2027-02-28");
  K.update(c, "K1", { noticeOn: "2027-04-06", cureDays: 10 });
  assert.match(K.warnings(c, { today: "2027-04-20" }).join(" "), /10-day time to fix in your notice ended 2027-04-16/);
  assert.ok(K.update(c, "K1", { cureDays: 0 }).error);
  assert.ok(K.remove(c, "O3").removed); assert.ok(K.remove(c, "K2").removed); assert.ok(K.remove(c, "K2").error);
});

test("contracts: find promises in the text, drafts, deadlines", () => {
  const text = `AGREEMENT. Valley Co-op shall pay each invoice within thirty (30) days of delivery. Hill Farm will deliver 200 bales of hay no later than March 1, 2099. The parties agree this is short. Buyer must pay a deposit of $500.00 by 02/15/2099; Seller is responsible for loading.`;
  const f = K.findObligations(text, { us: "Hill Farm", them: "Valley Co-op" });
  assert.strictEqual(f.length, 4);
  assert.deepStrictEqual(f.map(x => [x.who, x.due, x.amount, x.within]), [["them", "", 0, "thirty days"], ["us", "2099-03-01", 0, ""], ["", "2099-02-15", 50000, ""], ["", "", 0, ""]]);
  const c = {};
  K.add(c, { title: "Hay supply", party: "Valley Co-op", signedOn: "2099-01-05" });
  K.addObligation(c, "K1", { who: "them", what: "Pay invoice 1042", due: "2099-04-01", amount: "1800" });
  K.addObligation(c, "K1", { who: "us", what: "Deliver bales", due: "2099-03-01" });
  const r = K.reminderHtml(c, "K1", { name: "Sam", today: "2099-04-10" });
  assert.match(r, /Pay invoice 1042: due April 1, 2099 \(\$1,800\.00\)/); assert.doesNotMatch(r, /Deliver bales/); assert.match(r, /by April 17, 2099/);
  const b = K.breachNoticeHtml(c, "K1", { name: "Sam", today: "2099-04-10" });
  assert.match(b, /Notice of breach/); assert.match(b, /within 10 days, by April 20, 2099/); assert.match(b, /Amount past due: \$1,800\.00/);
  const ids = DeadlineRules.list({ contracts: c.contracts }).filter(e => e.kind === "contract").map(e => e.id).sort();
  assert.ok(ids.includes("ct-O1") && ids.includes("ct-O2"));
});
