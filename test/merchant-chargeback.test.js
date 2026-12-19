const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/merchant-chargeback");
const DeadlineRules = require("../modules/deadline-rules");

test("chargebacks: add, validate, warnings", () => {
  const c = {};
  assert.ok(M.addDispute(c, {}).error);
  assert.ok(M.addDispute(c, { customer: "Kim", reason: "angry" }).error);
  assert.ok(M.addDispute(c, { customer: "Kim", respondBy: "soon" }).error);
  assert.match(M.warnings(c).join(" "), /Add the dispute/);
  const d = M.addDispute(c, { customer: "Kim Lee", amount: "$1,250.00", reason: "not-received", chargedOn: "2027-03-01", respondBy: "2027-03-20" }).dispute;
  assert.strictEqual(d.id, "D1"); assert.strictEqual(d.amount, 125000);
  let w = M.warnings(c, { today: "2027-03-18" }).join(" ");
  assert.match(w, /evidence is due 2027-03-20/); assert.match(w, /no evidence picked/); assert.match(w, /proof of delivery/); assert.match(w, /not legal advice\.$/);
  assert.match(M.warnings(c, { today: "2027-03-25" }).join(" "), /has passed/);
  M.updateDispute(c, "D1", { tracking: "1Z999", deliveredOn: "2027-03-04" });
  M.toggleEvidence(c, "D1", "ex-1", true);
  w = M.warnings(c, { today: "2027-03-10" }).join(" ");
  assert.doesNotMatch(w, /no evidence picked|proof of delivery decides/);
  assert.ok(M.updateDispute(c, "D9", {}).error);
  assert.ok(M.updateDispute(c, "D1", { status: "maybe" }).error);
  const A = M.analysis(c, { today: "2027-03-18" });
  assert.deepStrictEqual([A.open, A.atStake, A.soon], [1, 125000, ["D1"]]);
  M.updateDispute(c, "D1", { status: "won" });
  assert.strictEqual(M.analysis(c).won, 125000);
});

test("chargebacks: suggested evidence, rebuttal and deadlines", () => {
  const c = {};
  M.set(c, { business: "Hill Farm Supply", processor: "Square" });
  M.addDispute(c, { customer: "Kim Lee", amount: "80", reason: "not-received", product: "Seed kit", chargedOn: "2099-03-01", deliveredOn: "2099-03-04", tracking: "1Z999", notifiedOn: "2099-03-15", respondBy: "2099-03-30" });
  const ex = [{ uid: "a", title: "UPS delivery photo" }, { uid: "b", title: "Invoice 1042" }, { uid: "c", title: "Lease" }, { uid: "d", title: "Texts with Kim", tags: ["message"] }];
  const s = M.suggestEvidence(c, "D1", ex);
  assert.deepStrictEqual(s.needs.map(n => n.have), [["a"], ["b"], ["d"]]);
  M.toggleEvidence(c, "D1", "a", true); M.toggleEvidence(c, "D1", "b", true); M.toggleEvidence(c, "D1", "b", false);
  const h = M.rebuttalHtml(c, "D1", { today: "2099-03-20", label: u => `Exhibit ${u.toUpperCase()}` });
  assert.match(h, /Hill Farm Supply/); assert.match(h, /Processor: Square/); assert.match(h, /delivered on March 4, 2099, tracking 1Z999/);
  assert.match(h, /Exhibit A/); assert.doesNotMatch(h, /Exhibit B/);
  const tl = h.slice(h.indexOf("Timeline")); assert.ok(tl.indexOf("March 1, 2099") < tl.indexOf("March 4, 2099") && tl.indexOf("March 4, 2099") < tl.indexOf("March 15, 2099"));
  const ids = DeadlineRules.list({ merchantChargebacks: c.merchantChargebacks }).filter(e => e.kind === "chargeback").map(e => e.id);
  assert.deepStrictEqual(ids, ["cb-respond-D1"]);
  M.updateDispute(c, "D1", { status: "responded" });
  assert.strictEqual(M.deadlineEntries(c).length, 0);
  assert.ok(M.remove(c, "D1").removed); assert.ok(M.remove(c, "D1").error);
});
