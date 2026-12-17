const test = require("node:test");
const assert = require("node:assert");
const U = require("../modules/unclaimed-property");
const DeadlineRules = require("../modules/deadline-rules");

test("owner, states to search and federal sources, with bad input refused", () => {
  const c = {};
  assert.ok(U.set(c, { owner: "Pat Doe", deceased: true, finderFee: "30" }).record);
  assert.ok(U.set(c, { finderFee: "130" }).error);
  assert.ok(U.setSearch(c, { state: "ga", searchedOn: "2026-01-02", found: true }).search);
  assert.ok(U.setSearch(c, { state: "fl" }).search);
  assert.ok(U.setSearch(c, { state: "Georgia" }).error);
  assert.ok(U.setSearch(c, { state: "TX", searchedOn: "Jan 2" }).error);
  U.setSearch(c, { state: "GA", found: false });   // updates, doesn't duplicate
  const t = U.read(c);
  assert.deepStrictEqual(t.searches.map(s => s.state), ["FL", "GA"]);
  assert.strictEqual(t.searches[1].searchedOn, "2026-01-02");
  assert.ok(U.setFederal(c, "treasury", "2026-01-03").federal.treasury);
  assert.ok(U.setFederal(c, "lottery", "2026-01-03").error);
  assert.ok(U.removeSearch(c, "FL").removed);
  assert.ok(U.removeSearch(c, "FL").error);
  const W = U.warnings(c);
  assert.ok(W.some(w => w.includes("death certificate")));
  assert.ok(W.some(w => w.includes("30%")));
  assert.ok(W.some(w => w.includes("scam")));
  assert.ok(W.pop().includes("not legal advice"));
});

test("claims: status, totals, the 90-day reminder and drafts", () => {
  const c = {};
  U.set(c, { owner: "Pat Doe" });
  assert.ok(U.addClaim(c, {}).error);
  assert.ok(U.addClaim(c, { state: "GA", filedOn: "1/2/2026" }).error);
  const a = U.addClaim(c, { state: "ga", holder: "Old Bank", amount: "312.40", claimNo: "C-77", filedOn: "2026-01-05", docs: "Claim form\nPhoto ID" }).claim;
  const b = U.addClaim(c, { holder: "Utility deposit", amount: "50" }).claim;
  assert.strictEqual(a.amount, 31240);
  assert.strictEqual(U.claimStatus(a, "2026-02-01"), "waiting");
  assert.strictEqual(U.claimStatus(a, "2026-04-05"), "late");
  assert.strictEqual(U.claimStatus(b, "2026-02-01"), "draft");
  assert.deepStrictEqual(U.totals(c), { found: 36240, paid: 0, claims: 2, searched: 0 });
  const d = U.deadlineEntries(c, { today: "2026-02-01" });
  assert.strictEqual(d.length, 1);
  assert.strictEqual(d[0].due, "2026-04-05");
  assert.ok(d[0].title.includes("GA unclaimed property claim (Old Bank)"));
  assert.ok(U.warnings(c, { today: "2026-05-01" }).some(w => w.includes("claim C-77")));
  const cover = U.coverHtml(c, a.id, { name: "Pat" });
  assert.ok(cover.includes("GA unclaimed property office") && cover.includes("<li>Photo ID</li>") && cover.includes("$312.40"));
  assert.ok(U.followHtml(c, a.id).includes("January 5, 2026"));
  assert.ok(U.updateClaim(c, a.id, { paidOn: "2026-03-01", paid: "312.40" }).claim);
  assert.strictEqual(U.claimStatus(U.read(c).claims[0]), "paid");
  assert.strictEqual(U.deadlineEntries(c, { today: "2026-02-01" }).length, 0);
  assert.ok(U.updateClaim(c, "nope", {}).error);
  assert.ok(U.removeClaim(c, b.id).removed);
  assert.strictEqual(U.totals(c).paid, 31240);
});

test("deadline rules pick up a waiting claim", () => {
  const c = {};
  U.addClaim(c, { state: "NY", holder: "Insurer", filedOn: "2026-01-05" });
  const list = DeadlineRules.list(c, { now: "2026-02-01" });
  assert.ok(list.some(e => String(e.id).startsWith("ucl-follow-")));
});
