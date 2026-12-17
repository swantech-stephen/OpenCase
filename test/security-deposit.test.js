// Security deposit (#784): the landlord's deadline, deductions, what can be claimed, letters and deadline entries
const test = require("node:test");
const assert = require("node:assert/strict");
const SD = require("../modules/security-deposit");
const DeadlineRules = require("../modules/deadline-rules");

test("the deadline follows the state; Texas waits for a forwarding address; Florida gives 30 days when they keep some", () => {
  const c = { caseInfo: { jurisdiction: "GA" } };
  SD.set(c, { amount: "1200", movedOutOn: "2026-06-01" });
  assert.equal(SD.deadline(c).dueOn, "2026-07-01");
  SD.set(c, { state: "TX" });
  assert.equal(SD.deadline(c).dueOn, "");
  assert.ok(SD.deadline(c).waitingForAddress);
  SD.set(c, { forwardingSentOn: "2026-06-10" });
  assert.equal(SD.deadline(c).dueOn, "2026-07-10");
  SD.set(c, { state: "FL" });
  assert.equal(SD.deadline(c).dueOn, "2026-06-16");
  SD.addDeduction(c, { what: "Carpet", amount: "300", kind: "damage" });
  assert.equal(SD.deadline(c).dueOn, "2026-07-01");
  SD.set(c, { state: "ZZ" });
  assert.match(SD.warnings(c).join(" "), /No rule stored for ZZ/);
});

test("disputed and unexplained amounts make the claim; wear and tear is always disputed", () => {
  const c = {};
  SD.set(c, { state: "CA", amount: "1000", returned: "300", movedOutOn: "2026-06-01", listReceivedOn: "2026-06-15" });
  SD.addDeduction(c, { what: "Paint", amount: "200", kind: "wear", disputed: false });
  SD.addDeduction(c, { what: "Broken window", amount: "350", kind: "damage", disputed: false });
  const t = SD.totals(c, { today: "2026-07-01" });
  assert.equal(t.withheld, 70000);
  assert.equal(t.disputed, 20000);
  assert.equal(t.unexplained, 15000);
  assert.equal(t.claim, 35000);
  assert.equal(t.late, false);
  assert.match(SD.warnings(c, { today: "2026-07-01" }).join(" "), /normal wear and tear/);
  assert.match(SD.addDeduction(c, { what: "x", amount: "1", kind: "nope" }).error, /Kind/);
});

test("in Georgia a missed deadline puts the whole withheld amount in play", () => {
  const c = {};
  SD.set(c, { state: "GA", amount: "1500", movedOutOn: "2026-05-01" });
  SD.addDeduction(c, { what: "Cleaning", amount: "200", kind: "cleaning", disputed: false });
  const t = SD.totals(c, { today: "2026-06-15" });
  assert.ok(t.late);
  assert.equal(t.claim, 150000);
  assert.match(SD.warnings(c, { today: "2026-06-15" }).join(" "), /hasn't returned it or sent a list/);
  assert.match(SD.claimText(c, { today: "2026-06-15" }), /did not return it or send an itemized list of damages by May 31, 2026/);
});

test("the demand letter escapes text, and the deadline shows in the list until the list arrives", () => {
  const c = {};
  SD.set(c, { state: "NC", landlord: "Oak <Rentals>", amount: "900", movedOutOn: "2026-12-01" });
  const html = SD.demandHtml(c, { name: "Pat", today: "2026-12-05" });
  assert.match(html, /Oak &lt;Rentals&gt;/);
  assert.match(html, /Please return \$900\.00/);
  const entries = DeadlineRules.list(c, { now: new Date("2026-12-05T12:00:00Z") }).filter(e => e.kind === "deposit-return");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].due, "2026-12-31");
  SD.set(c, { listReceivedOn: "2026-12-20" });
  assert.equal(DeadlineRules.list(c, { now: new Date("2026-12-05T12:00:00Z") }).filter(e => e.kind === "deposit-return").length, 0);
});
