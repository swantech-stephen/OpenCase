// Credit report errors (#785): items, disputes, the 30/45-day deadlines, warnings, letters and deadline entries
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/credit-dispute");
const DeadlineRules = require("../modules/deadline-rules");

test("addItem and addDispute validate their input", () => {
  const c = {};
  assert.match(C.addItem(c, {}).error, /furnisher/);
  assert.match(C.addItem(c, { furnisher: "Bank", bureaus: ["acme"] }).error, /Unknown bureau/);
  assert.match(C.addItem(c, { furnisher: "Bank", problem: "nope" }).error, /Problem/);
  const { item } = C.addItem(c, { furnisher: "Capital Bank", account: "1234", bureaus: ["Experian", "trans union"], problem: "notMine" });
  assert.deepEqual(item.bureaus, ["experian", "transunion"]);
  assert.match(C.addDispute(c, { itemIds: ["I9"], to: "experian", sentOn: "2026-03-01" }).error, /Which wrong items/);
  assert.match(C.addDispute(c, { itemIds: ["I1"], to: "acme", sentOn: "2026-03-01" }).error, /Send it to/);
  assert.match(C.addDispute(c, { itemIds: ["I1"], to: "experian" }).error, /When was it sent/);
  assert.equal(C.addDispute(c, { itemIds: ["I1"], to: "furnisher:Capital Bank", sentOn: "2026-03-01" }).dispute.id, "D1");
});

test("30 days from receipt, 45 with more information, 5 days of mail when receipt is unknown", () => {
  assert.equal(C.dueOn({ sentOn: "2026-03-01" }), "2026-04-05");
  assert.equal(C.dueOn({ sentOn: "2026-03-01", receivedOn: "2026-03-03" }), "2026-04-02");
  assert.equal(C.dueOn({ sentOn: "2026-03-01", receivedOn: "2026-03-03", moreInfoOn: "2026-03-20" }), "2026-04-17");
  assert.equal(C.dueOn({ sentOn: "2026-03-01", receivedOn: "2026-03-03", moreInfoOn: "2026-05-20" }), "2026-04-02");
});

test("warnings: undisputed bureaus, overdue answers, verified results, furnisher-only disputes and the time limit", () => {
  const c = { debtCase: { plaintiff: "Capital Bank" } };
  C.addItem(c, { furnisher: "Capital Bank", bureaus: ["experian", "equifax"], problem: "wrongBalance", discoveredOn: "2026-02-15" });
  C.addDispute(c, { itemIds: ["I1"], to: "furnisher:Capital Bank", sentOn: "2026-03-01" });
  let w = C.warnings(c, { today: "2026-03-10" }).join(" ");
  assert.match(w, /not yet disputed with Experian, Equifax/);
  assert.match(w, /doesn't let you sue that company/);
  assert.match(w, /by February 15, 2028/);
  assert.match(w, /Sued over a debt/);
  C.addDispute(c, { itemIds: ["I1"], to: "experian", sentOn: "2026-03-01", receivedOn: "2026-03-04" });
  w = C.warnings(c, { today: "2026-04-10" }).join(" ");
  assert.match(w, /Experian hasn't answered: the 30 days ended April 3, 2026/);
  assert.doesNotMatch(w, /doesn't let you sue/);
  C.updateDispute(c, "D2", { result: "verified", resultOn: "2026-04-01" });
  assert.match(C.warnings(c, { today: "2026-04-10" }).join(" "), /method of verification/);
});

test("the letter lists the bureau's items and escapes text; pending disputes show as deadlines", () => {
  const c = {};
  C.addItem(c, { furnisher: "A <Bank>", bureaus: ["equifax"], problem: "paidShownUnpaid", proof: "Paid 3/2025" });
  C.addItem(c, { furnisher: "Other Co", bureaus: ["experian"], problem: "duplicate" });
  const html = C.letterHtml(c, { to: "equifax", name: "Pat", today: "2026-03-01" });
  assert.match(html, /A &lt;Bank&gt;/);
  assert.doesNotMatch(html, /Other Co/);
  assert.match(html, /1681i/);
  C.addDispute(c, { itemIds: ["I1"], to: "equifax", sentOn: "2026-03-01" });
  const e = DeadlineRules.list(c, { now: new Date("2026-03-02T12:00:00Z") }).filter(x => x.kind === "credit-dispute");
  assert.equal(e.length, 1);
  assert.equal(e[0].due, "2026-04-05");
});
