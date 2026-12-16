const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/judgment-collection");
const DR = require("../modules/deadline-rules");

const base = (j = "GA") => ({ jurisdiction: j, partyRole: "PLAINTIFF", caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-1" }, timeline: [], interrogatories: [], documentRequests: [] });

test("the balance applies payments to interest first, then principal", () => {
  const c = base();
  J.set(c, { amount: "10,000.00", costs: "250", rate: 10, enteredOn: "2025-01-01", against: "Bob Ray" });
  assert.equal(J.state(c).amount, 1000000);
  assert.equal(J.state(c).costs, 25000);
  assert.ok(!J.addPayment(c, { on: "2025-07-01", amount: "1000" }).error);
  assert.match(J.addPayment(c, { on: "", amount: "5" }).error, /date/);
  const b = J.balance(c, { today: "2025-07-01" });
  const interest = Math.round(1025000 * 0.1 * 181 / 365);
  assert.equal(b.rows[0].toInterest, interest);
  assert.equal(b.rows[0].toPrincipal, 100000 - interest);
  assert.equal(b.balance, 1025000 - (100000 - interest));
  assert.equal(b.paid, 100000);
  assert.ok(b.perDay > 0);
  J.removePayment(c, J.state(c).payments[0].id);
  assert.equal(J.balance(c, { today: "2025-01-01" }).balance, 1025000);
});

test("no rate means no interest", () => {
  const c = base();
  J.set(c, { amount: "500", enteredOn: "2025-01-01" });
  assert.equal(J.balance(c, { today: "2026-01-01" }).balance, 50000);
});

test("steps come from the state's rules, with the renewal as a deadline", () => {
  const c = base("GA");
  J.set(c, { amount: "500", enteredOn: "2025-01-01" });
  const s = J.steps(c);
  assert.equal(s.rules.known, true);
  assert.ok(s.steps.length >= 3);
  assert.ok(s.renewal && s.renewal.due > "2025-01-01");
  J.markStep(c, s.steps[0].id, "2025-02-01");
  assert.equal(J.steps(c).steps[0].done, "2025-02-01");
  const d = DR.list(c).find(e => e.id === "judgment-renewal");
  assert.ok(d, "renewal shows in Deadlines");
  assert.equal(d.due, s.renewal.due);
  const other = base("ZZ-unknown");
  assert.ok(J.steps(other).steps.length > 0);
});

test("asset discovery names the debtor and the case", () => {
  const c = base();
  J.set(c, { against: "Bob Ray" });
  const html = J.discoveryHtml(c, { requester: "Ann Lee" });
  assert.match(html, /Bob Ray/);
  assert.match(html, /25-1/);
  assert.ok(J.ASSET_INTERROGATORIES.length > 3 && J.ASSET_REQUESTS.length > 3);
  assert.equal(J.money(123456), "$1,234.56");
});
