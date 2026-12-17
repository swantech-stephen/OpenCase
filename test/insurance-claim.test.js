// Insurance claim (#786): set, the contact log, damages, warnings, the demand letter and deadline entries
const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../modules/insurance-claim");
const Damages = require("../modules/damages");
const Settlement = require("../modules/settlement");
const DeadlineRules = require("../modules/deadline-rules");

test("set and logContact validate", () => {
  const c = {};
  assert.match(I.set(c, { whose: "yours" }).error, /whose/);
  assert.match(I.set(c, { kind: "boat" }).error, /kind/);
  assert.match(I.set(c, { demandDays: 500 }).error, /1 to 120/);
  assert.match(I.set(c, { limit: "abc" }).error, /policy limit/);
  I.set(c, { insurer: "Acme Mutual", whose: "theirs", limit: "25,000", kind: "auto" });
  assert.equal(c.insuranceClaim.limit, 2500000);
  assert.match(I.logContact(c, { on: "x", said: "hi" }).error, /When/);
  assert.match(I.logContact(c, { on: "2026-03-01" }).error, /said or promised/);
  assert.equal(I.logContact(c, { on: "2026-03-01", who: "Sam", said: "Opened claim", promised: "Send the estimate", followUpOn: "2026-03-08" }).contact.id, "K1");
});

test("warnings: recorded statement, overdue follow-ups, phone-only, over the limit, demand answer and the time limit", () => {
  const c = {};
  I.set(c, { insurer: "Acme", whose: "theirs", limit: "10000", demandAmount: "15000", demandSentOn: "2026-03-01", demandDays: 20 });
  I.logContact(c, { on: "2026-03-01", how: "phone", said: "Opened", promised: "Call back", followUpOn: "2026-03-05" });
  const w = I.warnings(c, { today: "2026-03-30" }).join(" ");
  assert.match(w, /claim number/);
  assert.match(w, /recorded statement/);
  assert.match(w, /Follow up: the adjuster promised "Call back"/);
  assert.match(w, /Confirm phone calls in an email/);
  assert.match(w, /more than the policy limit \(\$10,000\.00\)/);
  assert.match(w, /answer date passed on March 21, 2026 with no offer logged/);
  assert.match(w, /doesn't stop the time limit/);
  Settlement.addOffer(c, { date: "2026-03-25", from: "them", amount: "5000", terms: "Acme: first offer" });
  assert.doesNotMatch(I.warnings(c, { today: "2026-03-30" }).join(" "), /no offer logged/);
  I.markDone(c, "K1");
  assert.doesNotMatch(I.warnings(c, { today: "2026-03-30" }).join(" "), /Follow up:/);
});

test("the demand letter totals Damages and escapes text", () => {
  const c = {};
  I.set(c, { insurer: "Acme <Mutual>", claimNumber: "C-1", kind: "auto", lossOn: "2026-02-01", whose: "theirs" });
  Damages.addLine(c, { category: "Repair and replacement", description: "Body shop estimate", amount: "3200", date: "2026-02-10", cite: "Exhibit 2" });
  Damages.addLine(c, { category: "Out-of-pocket", description: "Rental car", amount: "450.50" });
  const html = I.demandHtml(c, { name: "Pat", today: "2026-03-01" });
  assert.match(html, /Acme &lt;Mutual&gt;/);
  assert.match(html, /Body shop estimate/);
  assert.match(html, /I demand \$3,650\.50/);
  assert.match(html, /within 30 days/);
});

test("deadline entries for the demand's answer and open follow-ups", () => {
  const c = {};
  I.set(c, { insurer: "Acme", demandSentOn: "2026-03-01", demandDays: 15 });
  I.logContact(c, { on: "2026-03-02", said: "Reviewing", promised: "Decision", followUpOn: "2026-03-09" });
  const e = DeadlineRules.list(c, { now: new Date("2026-03-03T12:00:00Z") }).filter(x => /^insurance-/.test(x.kind));
  assert.deepEqual(e.map(x => [x.kind, x.due]).sort(), [["insurance-demand", "2026-03-16"], ["insurance-followup", "2026-03-09"]]);
});
